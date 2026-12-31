import SwiftUI
import Speech
import AVFoundation

struct CreateProphecyView: View {
    @EnvironmentObject var appState: AppState
    @ObservedObject private var templateManager = TemplateManager.shared
    @State private var searchText = ""
    @State private var selectedCategory: TemplateCategory? = nil
    @State private var selectedTemplate: ProphecyTemplate? = nil
    @State private var showingNaturalLanguageFlow = false
    @State private var agentChatViewId = UUID() // Stable ID for agent chat view
    
    // Sort and filter state - default to recently added, user's country
    @State private var selectedSort: SortOption = .recent
    @State private var showWorldwideOnly = false
    
    // Template refresh state
    @State private var refreshStatus: APIClient.RefreshStatusResponse?
    @State private var isRefreshing = false
    @State private var refreshMessage: String?
    @State private var pendingRefreshJobId: String? = nil
    @State private var isGeneratingTemplates = false
    
    // Cached converted templates - avoids expensive mapping on every render
    @State private var cachedPinnedTemplates: [ProphecyTemplate] = []
    @State private var cachedApiTemplates: [ProphecyTemplate] = []
    @State private var hasAttemptedFetch = false // Track if we've attempted to fetch templates
    
    enum SortOption: String, CaseIterable {
        case `default` = "Default"
        case popular = "Popular"
        case rating = "Highest Rating"
        case mostRatings = "Most Ratings"
        case recent = "Recently Added"
        
        var apiValue: APIClient.TemplateSortOption {
            switch self {
            case .default: return .default
            case .popular: return .popular
            case .rating: return .rating
            case .mostRatings: return .mostRatings
            case .recent: return .recent
            }
        }
        
        var icon: String {
            switch self {
            case .default: return "sparkles"
            case .popular: return "flame.fill"
            case .rating: return "star.fill"
            case .mostRatings: return "star.circle.fill"
            case .recent: return "clock.fill"
            }
        }
    }
    
    // Focus state for text input
    @FocusState private var isWishInputFocused: Bool
    
    // Speech recognition
    @StateObject private var speechRecognizer = SpeechRecognizer()
    
    // Template passed from home screen pills
    var preselectedTemplate: ProphecyTemplate?
    
    // Initial prompt for shared prophecies
    var initialPrompt: String?
    
    init(selectedTemplate: ProphecyTemplate? = nil, initialPrompt: String? = nil) {
        self.preselectedTemplate = selectedTemplate
        self.initialPrompt = initialPrompt
    }
    
    // Convert API template to ProphecyTemplate format
    private func convertTemplate(_ item: APIClient.TemplateListItem) -> ProphecyTemplate {
        ProphecyTemplate(
            id: item.id,
            name: item.name,
            description: item.description,
            category: TemplateCategory(rawValue: item.category) ?? .daily,
            usedBy: item.executionCount ?? item.usageCount ?? 0,
            icon: item.sfSymbol,
            viralHook: item.viralAngle,
            prompts: [],
            averageRating: item.averageRating,
            ratingCount: item.ratingCount,
            isPinned: item.isPinned ?? false
        )
    }
    
    // Pinned templates (from cache)
    private var pinnedTemplates: [ProphecyTemplate] {
        cachedPinnedTemplates
    }
    
    // Regular (non-pinned) templates (from cache)
    private var apiTemplates: [ProphecyTemplate] {
        cachedApiTemplates
    }
    
    // Use API templates - no MockData fallback (templates are now in database)
    private var availableTemplates: [ProphecyTemplate] {
        // Always use cached API templates (from database)
        return cachedApiTemplates
    }
    
    // Update cached templates when manager data changes
    private func updateCachedTemplates() {
        cachedPinnedTemplates = templateManager.pinnedTemplates.map { convertTemplate($0) }
        cachedApiTemplates = templateManager.templates.map { convertTemplate($0) }
        print("[CreateProphecyView] Updated cache: \(cachedApiTemplates.count) templates, \(cachedPinnedTemplates.count) pinned")
    }
    
    // Check if popularity data is available
    private var hasPopularityData: Bool {
        templateManager.meta?.hasEnoughDataForPopularity ?? false
    }
    
    var body: some View {
        ZStack {
            PSColors.background
                .ignoresSafeArea()
            
            ScrollView {
                VStack(spacing: 24) {
                    // Natural Language Input
                    naturalLanguageInput
                    
                    // Divider
                    dividerWithText("or choose a template")
                    
                    // Sort and Filter Controls
                    sortFilterControls
                    
                    // Category Pills
                    categoryPills
                    
                    // Template Grid
                    templateGrid
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .onTapGesture {
                // Dismiss keyboard when tapping outside input
                isWishInputFocused = false
            }
        }
        .navigationTitle("Create Prophecy")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(PSColors.background, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            // Mark that we've attempted a fetch
            hasAttemptedFetch = true
            // Fetch templates sorted by rating, filtered to user's country
            await templateManager.fetchTemplates(
                sort: selectedSort.apiValue,
                country: showWorldwideOnly ? "worldwide" : nil
            )
            updateCachedTemplates()
        }
        .onChange(of: templateManager.isLoading) { _, isLoading in
            // Update cache when loading completes
            if !isLoading {
                updateCachedTemplates()
            }
        }
        .onAppear {
            // Initialize cache from current data
            updateCachedTemplates()
            // If a template was preselected from home, go directly to prompts
            if let template = preselectedTemplate {
                selectedTemplate = template
            }
            // If an initial prompt was provided (e.g., from share), pre-fill and start flow
            if let prompt = initialPrompt, !prompt.isEmpty {
                searchText = prompt
                // Automatically start the natural language flow
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) {
                    showingNaturalLanguageFlow = true
                }
            }
        }
        .sheet(item: $selectedTemplate) { template in
            SmartPromptFlowView(template: template)
                .environmentObject(appState)
        }
        .sheet(isPresented: $showingNaturalLanguageFlow) {
            AgentChatView(initialPrompt: searchText)
                .environmentObject(appState)
                .id(agentChatViewId) // Use stable ID (updated when sheet opens)
                .interactiveDismissDisabled() // Prevent accidental swipe-to-dismiss
        }
        .onChange(of: showingNaturalLanguageFlow) { _, isShowing in
            if isShowing {
                // Generate new ID when sheet opens to ensure fresh instance
                agentChatViewId = UUID()
            }
        }
    }
    
    // MARK: - Natural Language Input
    
    private var naturalLanguageInput: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Make a wish...")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            HStack(spacing: 12) {
                // Text input with mic button inside
                HStack {
                    TextField("I wish I never forgot birthdays...", text: $searchText)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textPrimary)
                        .focused($isWishInputFocused)
                        .submitLabel(.go)
                        .onSubmit {
                            if !searchText.isEmpty {
                                showingNaturalLanguageFlow = true
                            }
                        }
                        .toolbar {
                            ToolbarItemGroup(placement: .keyboard) {
                                Spacer()
                                Button("Done") {
                                    isWishInputFocused = false
                                }
                                .foregroundColor(PSColors.primary)
                            }
                        }
                    
                    // Microphone button - with explicit tap area
                    Button(action: toggleDictation) {
                        ZStack {
                            if speechRecognizer.isRecording {
                                // Pulsing animation when recording
                                Circle()
                                    .fill(Color.red.opacity(0.2))
                                    .frame(width: 36, height: 36)
                                    .scaleEffect(speechRecognizer.isRecording ? 1.2 : 1.0)
                                    .animation(.easeInOut(duration: 0.8).repeatForever(autoreverses: true), value: speechRecognizer.isRecording)
                            }
                            
                            Image(systemName: speechRecognizer.isRecording ? "mic.fill" : "mic")
                                .font(.system(size: 18, weight: .medium))
                                .foregroundColor(speechRecognizer.isRecording ? .red : PSColors.textSecondary)
                        }
                        .frame(width: 44, height: 44) // Minimum tap target size
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain) // Prevent button from expanding
                }
                .padding(.leading, 16)
                .padding(.vertical, 12)
                .padding(.trailing, 8)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(isWishInputFocused ? PSColors.primary : (speechRecognizer.isRecording ? Color.red : PSColors.cardBorder), lineWidth: isWishInputFocused || speechRecognizer.isRecording ? 2 : 1)
                )
                .contentShape(Rectangle()) // Make entire area tappable for focus
                .onTapGesture {
                    isWishInputFocused = true
                }
                
                if !searchText.isEmpty {
                    Button(action: {
                        showingNaturalLanguageFlow = true
                    }) {
                        Image(systemName: "arrow.right.circle.fill")
                            .font(.system(size: 32))
                            .foregroundColor(PSColors.primary)
                    }
                }
            }
            
            // Recording status hint
            if speechRecognizer.isRecording {
                HStack(spacing: 6) {
                    Circle()
                        .fill(Color.red)
                        .frame(width: 8, height: 8)
                    Text("Listening... tap mic to stop")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                }
                .transition(.opacity)
            }
        }
        .onChange(of: speechRecognizer.transcript) { _, newValue in
            if !newValue.isEmpty {
                searchText = newValue
            }
        }
        .animation(.easeInOut(duration: 0.2), value: speechRecognizer.isRecording)
    }
    
    private func toggleDictation() {
        if speechRecognizer.isRecording {
            speechRecognizer.stopRecording()
        } else {
            speechRecognizer.startRecording()
        }
    }
    
    // MARK: - Divider
    
    private func dividerWithText(_ text: String) -> some View {
        HStack {
            Rectangle()
                .fill(PSColors.cardBorder)
                .frame(height: 1)
            
            Text(text)
                .font(PSTypography.caption)
                .foregroundColor(PSColors.textTertiary)
                .padding(.horizontal, 8)
            
            Rectangle()
                .fill(PSColors.cardBorder)
                .frame(height: 1)
        }
    }
    
    // MARK: - Sort and Filter Controls
    
    private var sortFilterControls: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                // Sort dropdown
                Menu {
                    ForEach(SortOption.allCases, id: \.self) { option in
                        Button(action: {
                            selectedSort = option
                            Task {
                                await templateManager.fetchTemplates(
                                    sort: option.apiValue,
                                    country: showWorldwideOnly ? "worldwide" : nil
                                )
                            }
                        }) {
                            Label(option.rawValue, systemImage: option.icon)
                            if selectedSort == option {
                                Image(systemName: "checkmark")
                            }
                        }
                    }
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: selectedSort.icon)
                            .font(.system(size: 12))
                        Text(selectedSort.rawValue)
                            .font(PSTypography.buttonSmall)
                        Image(systemName: "chevron.down")
                            .font(.system(size: 10))
                    }
                    .foregroundColor(PSColors.textPrimary)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(PSColors.cardBackground)
                    .cornerRadius(8)
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(PSColors.cardBorder, lineWidth: 1)
                    )
                }
                
                // Worldwide filter toggle
                Button(action: {
                    showWorldwideOnly.toggle()
                    Task {
                        await templateManager.fetchTemplates(
                            sort: selectedSort.apiValue,
                            country: showWorldwideOnly ? "worldwide" : nil
                        )
                    }
                }) {
                    HStack(spacing: 6) {
                        Image(systemName: showWorldwideOnly ? "globe.americas.fill" : "location.fill")
                            .font(.system(size: 12))
                        Text(showWorldwideOnly ? "Worldwide" : "My Region")
                            .font(PSTypography.buttonSmall)
                    }
                    .foregroundColor(showWorldwideOnly ? PSColors.primary : PSColors.textPrimary)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(showWorldwideOnly ? PSColors.primary.opacity(0.15) : PSColors.cardBackground)
                    .cornerRadius(8)
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(showWorldwideOnly ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
                    )
                }
                
                Spacer()
                
                // Refresh templates button
                Button(action: { Task { await refreshTemplates() } }) {
                    HStack(spacing: 4) {
                        if isRefreshing {
                            ProgressView()
                                .scaleEffect(0.7)
                                .tint(PSColors.primary)
                        } else {
                            Image(systemName: "arrow.triangle.2.circlepath")
                                .font(.system(size: 12))
                        }
                        if let status = refreshStatus {
                            Text(status.isUnlimited ? "∞" : "\(status.remaining)")
                                .font(PSTypography.captionBold)
                        }
                    }
                    .foregroundColor(canRefresh ? PSColors.primary : PSColors.textTertiary)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .background(PSColors.cardBackground)
                    .cornerRadius(8)
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(canRefresh ? PSColors.primary.opacity(0.5) : PSColors.cardBorder, lineWidth: 1)
                    )
                }
                .disabled(!canRefresh || isRefreshing)
            }
            
            // Refresh message toast
            if let message = refreshMessage {
                Text(message)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
        }
        .task {
            await loadRefreshStatus()
        }
    }
    
    private var canRefresh: Bool {
        guard let status = refreshStatus else { return false }
        return status.canRefresh
    }
    
    private func loadRefreshStatus() async {
        guard let token = KeychainHelper.shared.accessToken else { return }
        do {
            refreshStatus = try await APIClient.shared.getRefreshStatus(accessToken: token)
        } catch {
            print("Error loading refresh status: \(error)")
        }
    }
    
    private func refreshTemplates() async {
        guard let token = KeychainHelper.shared.accessToken else { return }
        
        isRefreshing = true
        refreshMessage = nil
        
        do {
            let result = try await APIClient.shared.refreshTemplates(accessToken: token)
            
            if result.success == true {
                // Check if this is an async job
                if result.isAsync == true, let jobId = result.jobId {
                    pendingRefreshJobId = jobId
                    isGeneratingTemplates = true
                    refreshMessage = result.message ?? "Generating new templates..."
                    
                    // Start polling for job completion
                    pollJobStatus(jobId: jobId)
                } else {
                    refreshMessage = result.message
                    // Reload templates and status
                    await templateManager.fetchTemplates(
                        sort: selectedSort.apiValue,
                        country: showWorldwideOnly ? "worldwide" : nil
                    )
                    await loadRefreshStatus()
                }
            } else if let error = result.error {
                refreshMessage = error
                if let upgrade = result.upgradeMessage {
                    refreshMessage = "\(error). \(upgrade)"
                }
            }
        } catch {
            refreshMessage = "Failed to refresh"
        }
        
        isRefreshing = false
        
        // Only clear message if not generating (async will handle its own cleanup)
        if !isGeneratingTemplates {
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                refreshMessage = nil
            }
        }
    }
    
    private func pollJobStatus(jobId: String) {
        guard let token = KeychainHelper.shared.accessToken else { return }
        
        Task {
            // Poll every 2 seconds
            var attempts = 0
            let maxAttempts = 60 // 2 minutes max
            
            while attempts < maxAttempts {
                attempts += 1
                
                do {
                    try await Task.sleep(nanoseconds: 2_000_000_000) // 2 seconds
                    
                    let status = try await APIClient.shared.getRefreshJobStatus(jobId: jobId, accessToken: token)
                    
                    if status.status == "completed" {
                        // Job completed! Refresh templates
                        await MainActor.run {
                            isGeneratingTemplates = false
                            pendingRefreshJobId = nil
                            refreshMessage = status.result?.message ?? "✨ New templates ready!"
                        }
                        
                        await templateManager.fetchTemplates(
                            sort: selectedSort.apiValue,
                            country: showWorldwideOnly ? "worldwide" : nil
                        )
                        await loadRefreshStatus()
                        
                        // Clear message after 3 seconds
                        await MainActor.run {
                            DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                                refreshMessage = nil
                            }
                        }
                        return
                    } else if status.status == "failed" {
                        await MainActor.run {
                            isGeneratingTemplates = false
                            pendingRefreshJobId = nil
                            refreshMessage = status.error ?? "Generation failed"
                            
                            DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                                refreshMessage = nil
                            }
                        }
                        return
                    }
                    // Still running, continue polling
                } catch {
                    print("Error polling job status: \(error)")
                }
            }
            
            // Timeout
            await MainActor.run {
                isGeneratingTemplates = false
                pendingRefreshJobId = nil
                refreshMessage = "Generation timed out"
                
                DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                    refreshMessage = nil
                }
            }
        }
    }
    
    // MARK: - Category Pills
    
    private var categoryPills: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                CategoryPill(
                    title: "All",
                    sfSymbol: "sparkles",
                    isSelected: selectedCategory == nil,
                    action: { selectedCategory = nil }
                )
                
                ForEach(TemplateCategory.allCases, id: \.self) { category in
                    CategoryPill(
                        title: category.displayName,
                        sfSymbol: category.sfSymbol,
                        isSelected: selectedCategory == category,
                        action: { selectedCategory = category }
                    )
                }
            }
        }
    }
    
    // MARK: - Template Grid
    
    private var templateGrid: some View {
        let filteredPinned = selectedCategory == nil
            ? pinnedTemplates
            : pinnedTemplates.filter { $0.category == selectedCategory }
        
        let filteredTemplates = selectedCategory == nil
            ? availableTemplates
            : availableTemplates.filter { $0.category == selectedCategory }
        
        return VStack(alignment: .leading, spacing: 20) {
            // Pinned templates section (if any)
            if !filteredPinned.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Image(systemName: "pin.fill")
                            .font(.system(size: 14))
                            .foregroundColor(PSColors.primary)
                        Text("Pinned")
                            .font(PSTypography.bodyBold)
                            .foregroundColor(PSColors.textPrimary)
                    }
                    
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 16) {
                        ForEach(filteredPinned) { template in
                            TemplateCard(
                                template: template,
                                isPinned: true,
                                onPin: { togglePin(template) }
                            ) {
                                selectedTemplate = template
                            }
                        }
                    }
                }
            }
            
            // Regular templates
            if !filteredTemplates.isEmpty || isGeneratingTemplates {
                if !filteredPinned.isEmpty {
                    // Show header only if there are pinned templates above
                    HStack {
                        Image(systemName: "sparkles")
                            .font(.system(size: 14))
                            .foregroundColor(PSColors.textSecondary)
                        Text("All Templates")
                            .font(PSTypography.bodyBold)
                            .foregroundColor(PSColors.textPrimary)
                    }
                }
                
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 16) {
                    // Show generating cards first
                    if isGeneratingTemplates {
                        ForEach(0..<3, id: \.self) { _ in
                            GeneratingTemplateCard()
                        }
                    }
                    
                    ForEach(filteredTemplates) { template in
                        TemplateCard(
                            template: template,
                            isPinned: false,
                            onPin: { togglePin(template) }
                        ) {
                            selectedTemplate = template
                        }
                    }
                }
            }
        }
    }
    
    // MARK: - Generating Template Card
    
    private struct GeneratingTemplateCard: View {
        @State private var animationPhase: Double = 0
        
        var body: some View {
            VStack(alignment: .leading, spacing: 12) {
                // Shimmer icon placeholder
                RoundedRectangle(cornerRadius: 12)
                    .fill(
                        LinearGradient(
                            gradient: Gradient(colors: [
                                PSColors.cardBackground,
                                PSColors.primary.opacity(0.2),
                                PSColors.cardBackground
                            ]),
                            startPoint: UnitPoint(x: animationPhase - 1, y: 0.5),
                            endPoint: UnitPoint(x: animationPhase, y: 0.5)
                        )
                    )
                    .frame(width: 48, height: 48)
                
                // Shimmer text placeholders
                VStack(alignment: .leading, spacing: 8) {
                    RoundedRectangle(cornerRadius: 4)
                        .fill(
                            LinearGradient(
                                gradient: Gradient(colors: [
                                    PSColors.cardBackground,
                                    PSColors.primary.opacity(0.15),
                                    PSColors.cardBackground
                                ]),
                                startPoint: UnitPoint(x: animationPhase - 1, y: 0.5),
                                endPoint: UnitPoint(x: animationPhase, y: 0.5)
                            )
                        )
                        .frame(height: 14)
                    
                    RoundedRectangle(cornerRadius: 4)
                        .fill(
                            LinearGradient(
                                gradient: Gradient(colors: [
                                    PSColors.cardBackground,
                                    PSColors.primary.opacity(0.1),
                                    PSColors.cardBackground
                                ]),
                                startPoint: UnitPoint(x: animationPhase - 1, y: 0.5),
                                endPoint: UnitPoint(x: animationPhase, y: 0.5)
                            )
                        )
                        .frame(width: 80, height: 12)
                }
                
                Spacer()
                
                // "Generating..." label
                HStack(spacing: 6) {
                    ProgressView()
                        .scaleEffect(0.6)
                        .tint(PSColors.primary)
                    
                    Text("Generating...")
                        .font(.system(size: 11, weight: .medium))
                        .foregroundColor(PSColors.primary)
                }
            }
            .padding(16)
            .frame(height: 160)
            .background(
                RoundedRectangle(cornerRadius: 16)
                    .fill(PSColors.cardBackground)
                    .overlay(
                        RoundedRectangle(cornerRadius: 16)
                            .stroke(PSColors.primary.opacity(0.3), lineWidth: 1)
                    )
            )
            .onAppear {
                withAnimation(.easeInOut(duration: 1.5).repeatForever(autoreverses: false)) {
                    animationPhase = 2
                }
            }
        }
    }
    
    private func togglePin(_ template: ProphecyTemplate) {
        Task {
            _ = await templateManager.togglePin(templateId: template.id)
        }
    }
}

// MARK: - Category Pill

struct CategoryPill: View {
    let title: String
    let sfSymbol: String
    let isSelected: Bool
    let action: () -> Void
    
    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Image(systemName: sfSymbol)
                    .font(.system(size: 12, weight: .medium))
                Text(title)
                    .font(PSTypography.buttonSmall)
            }
            .foregroundColor(isSelected ? PSColors.background : PSColors.textPrimary)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .background(isSelected ? PSColors.primary : PSColors.cardBackground)
            .cornerRadius(20)
            .overlay(
                RoundedRectangle(cornerRadius: 20)
                    .stroke(isSelected ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
            )
        }
    }
}

// MARK: - Template Card

struct TemplateCard: View {
    let template: ProphecyTemplate
    var isPinned: Bool = false
    var onPin: (() -> Void)? = nil
    let action: () -> Void
    
    var body: some View {
        ZStack(alignment: .topTrailing) {
            Button(action: action) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .top) {
                        // SF Symbol in circle
                        ZStack {
                            Circle()
                                .fill(PSColors.primary.opacity(0.15))
                                .frame(width: 40, height: 40)
                            
                            Image(systemName: template.sfSymbol)
                                .font(.system(size: 18, weight: .medium))
                                .foregroundColor(PSColors.primary)
                        }
                        
                        Spacer()
                        
                        // Usage count and rating (leave space for pin button)
                        VStack(alignment: .trailing, spacing: 2) {
                            if template.usedBy > 0 {
                                HStack(spacing: 3) {
                                    Image(systemName: "person.2.fill")
                                        .font(.system(size: 9))
                                    Text(formatUsedBy(template.usedBy))
                                        .font(PSTypography.caption)
                                }
                                .foregroundColor(PSColors.textTertiary)
                            }
                            
                            // Show rating or "No rating"
                            if let avgRating = template.averageRating, let count = template.ratingCount, count > 0 {
                                HStack(spacing: 2) {
                                    Image(systemName: "star.fill")
                                        .font(.system(size: 9))
                                        .foregroundColor(.yellow)
                                    Text(String(format: "%.1f", avgRating))
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textTertiary)
                                    Text("(\(count))")
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textTertiary.opacity(0.7))
                                }
                            } else {
                                HStack(spacing: 2) {
                                    Image(systemName: "star")
                                        .font(.system(size: 9))
                                        .foregroundColor(PSColors.textTertiary.opacity(0.5))
                                    Text("No rating")
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textTertiary.opacity(0.7))
                                }
                            }
                        }
                        .padding(.trailing, 28) // Make room for pin button
                    }
                    
                    Text(template.name)
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                        .lineLimit(1)
                    
                    Text(template.description)
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                    
                    Spacer()
                    
                    HStack {
                        Text("Use This")
                            .font(PSTypography.captionBold)
                        Image(systemName: "arrow.right")
                            .font(.system(size: 10, weight: .semibold))
                    }
                    .foregroundColor(PSColors.primary)
                }
                .padding(14)
                .frame(height: 180)
                .background(PSColors.cardBackground)
                .cornerRadius(16)
                .overlay(
                    RoundedRectangle(cornerRadius: 16)
                        .stroke(isPinned ? PSColors.primary : PSColors.cardBorder, lineWidth: isPinned ? 2 : 1)
                )
            }
            .buttonStyle(.plain)
            .contextMenu {
                if let onPin = onPin {
                    Button(action: onPin) {
                        Label(isPinned ? "Unpin" : "Pin Template", systemImage: isPinned ? "pin.slash" : "pin")
                    }
                }
            }
            
            // Pin button - always visible, tappable
            if let onPin = onPin {
                Button(action: onPin) {
                    Image(systemName: isPinned ? "pin.fill" : "pin")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundColor(isPinned ? .white : PSColors.textTertiary)
                        .frame(width: 32, height: 32)
                        .background(isPinned ? PSColors.primary : PSColors.cardBackground)
                        .clipShape(Circle())
                        .overlay(
                            Circle()
                                .stroke(isPinned ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
                        )
                }
                .buttonStyle(.plain)
                .offset(x: -8, y: 8)
            }
        }
    }
    
    private func formatUsedBy(_ count: Int) -> String {
        if count >= 1000 {
            return String(format: "%.1fk", Double(count) / 1000)
        }
        return "\(count)"
    }
}

#Preview {
    CreateProphecyView()
        .environmentObject(AppState())
}

// MARK: - Speech Recognizer

@MainActor
class SpeechRecognizer: ObservableObject {
    @Published var transcript = ""
    @Published var isRecording = false
    @Published var errorMessage: String?
    
    private var audioEngine: AVAudioEngine?
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private let speechRecognizer = SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
    
    func startRecording() {
        // Reset state
        transcript = ""
        errorMessage = nil
        
        // Request authorization
        SFSpeechRecognizer.requestAuthorization { [weak self] status in
            Task { @MainActor in
                guard let self = self else { return }
                
                switch status {
                case .authorized:
                    self.beginRecording()
                case .denied:
                    self.errorMessage = "Speech recognition access denied"
                case .restricted:
                    self.errorMessage = "Speech recognition restricted on this device"
                case .notDetermined:
                    self.errorMessage = "Speech recognition not authorized"
                @unknown default:
                    self.errorMessage = "Unknown authorization status"
                }
            }
        }
    }
    
    private func beginRecording() {
        // Stop any existing task
        recognitionTask?.cancel()
        recognitionTask = nil
        
        // Configure audio session
        let audioSession = AVAudioSession.sharedInstance()
        do {
            try audioSession.setCategory(.record, mode: .measurement, options: .duckOthers)
            try audioSession.setActive(true, options: .notifyOthersOnDeactivation)
        } catch {
            errorMessage = "Failed to set up audio session"
            return
        }
        
        audioEngine = AVAudioEngine()
        guard let audioEngine = audioEngine else { return }
        
        recognitionRequest = SFSpeechAudioBufferRecognitionRequest()
        guard let recognitionRequest = recognitionRequest else { return }
        
        recognitionRequest.shouldReportPartialResults = true
        recognitionRequest.taskHint = .dictation
        
        let inputNode = audioEngine.inputNode
        let recordingFormat = inputNode.outputFormat(forBus: 0)
        
        inputNode.installTap(onBus: 0, bufferSize: 1024, format: recordingFormat) { buffer, _ in
            self.recognitionRequest?.append(buffer)
        }
        
        audioEngine.prepare()
        
        do {
            try audioEngine.start()
            isRecording = true
        } catch {
            errorMessage = "Failed to start audio engine"
            return
        }
        
        recognitionTask = speechRecognizer?.recognitionTask(with: recognitionRequest) { [weak self] result, error in
            Task { @MainActor in
                guard let self = self else { return }
                
                if let result = result {
                    self.transcript = result.bestTranscription.formattedString
                }
                
                if error != nil || result?.isFinal == true {
                    self.stopRecording()
                }
            }
        }
    }
    
    func stopRecording() {
        audioEngine?.stop()
        audioEngine?.inputNode.removeTap(onBus: 0)
        recognitionRequest?.endAudio()
        recognitionTask?.cancel()
        
        audioEngine = nil
        recognitionRequest = nil
        recognitionTask = nil
        isRecording = false
        
        // Reset audio session
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}

