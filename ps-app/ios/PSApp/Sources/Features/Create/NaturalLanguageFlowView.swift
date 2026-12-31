import SwiftUI

/// Flow for AI-generated prophecies from natural language input
struct NaturalLanguageFlowView: View {
    let initialPrompt: String
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var appState: AppState
    
    @State private var isAnalyzing = true
    @State private var analysisResult: APIClient.AnalyzePromptResponse?
    @State private var currentPromptIndex = 0
    @State private var promptValues: [String: String] = [:]
    @State private var isCreating = false
    @State private var showingSuccess = false
    @State private var createdProphecyName: String?
    @State private var createdProphecyId: String?
    @State private var error: String?
    @State private var showingTemplateMatch = false
    @State private var showingCancelConfirmation = false
    
    // Focus state for text fields
    @FocusState private var isTextFieldFocused: Bool
    
    // Track if user has made progress (filled any prompts)
    private var hasProgress: Bool {
        !promptValues.isEmpty || currentPromptIndex > 0
    }
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if isAnalyzing {
                    analyzingView
                } else if let result = analysisResult {
                    if result.needsClarification == true {
                        // Unclear intent - ask clarifying questions
                        clarificationView(result: result)
                    } else if result.suggestAlternatives == true {
                        // Infeasible request - suggest alternatives
                        alternativesView(result: result)
                    } else if result.unsupported == true {
                        unsupportedView(reason: result.reason, hint: result.desktopHint)
                    } else if showingTemplateMatch, let templateName = result.matchedTemplateName {
                        templateMatchView(templateName: templateName, suggestion: result.suggestion)
                    } else if showingSuccess {
                        SuccessView(
                            templateName: createdProphecyName ?? result.prophecyPreview?.name ?? "New Automation",
                            templateDescription: result.prophecyPreview?.description ?? "",
                            prophecyId: createdProphecyId,
                            onDone: {
                                appState.selectedTab = .home
                                dismiss()
                            }
                        )
                    } else if let prompts = result.prompts, !prompts.isEmpty, result.prophecyPreview != nil {
                        promptFlowView(result: result)
                    } else {
                        // Fallback - shouldn't happen but handle gracefully
                        clarificationView(result: result)
                    }
                }
            }
            .navigationTitle(isAnalyzing ? "Analyzing..." : "Set Up")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if !showingSuccess {
                    ToolbarItem(placement: .navigationBarLeading) {
                        Button("Cancel") {
                            // Show confirmation if user has made progress
                            if hasProgress {
                                showingCancelConfirmation = true
                            } else {
                                dismiss()
                            }
                        }
                        .foregroundColor(PSColors.textSecondary)
                    }
                }
            }
            .confirmationDialog("Discard Changes?", isPresented: $showingCancelConfirmation, titleVisibility: .visible) {
                Button("Discard", role: .destructive) {
                    dismiss()
                }
                Button("Continue Creating", role: .cancel) {}
            } message: {
                Text("You'll lose your progress if you cancel now.")
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
        .interactiveDismissDisabled(!showingSuccess && (analysisResult != nil || isAnalyzing))
        .task {
            await analyzePrompt()
        }
    }
    
    // MARK: - Analyzing View
    
    private var analyzingView: some View {
        VStack(spacing: 24) {
            Spacer()
            
            // Animated thinking indicator
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.1))
                    .frame(width: 100, height: 100)
                
                Image(systemName: "wand.and.stars")
                    .font(.system(size: 40))
                    .foregroundColor(PSColors.primary)
                    .symbolEffect(.pulse)
            }
            
            Text("Analyzing your wish...")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            Text("\"\(initialPrompt)\"")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
            
            Spacer()
        }
    }
    
    // MARK: - Clarification View (when intent is unclear)
    
    private func clarificationView(result: APIClient.AnalyzePromptResponse) -> some View {
        ScrollView {
            VStack(spacing: 24) {
                // Header
                VStack(spacing: 12) {
                    ZStack {
                        Circle()
                            .fill(PSColors.accent.opacity(0.15))
                            .frame(width: 80, height: 80)
                        
                        Image(systemName: "questionmark.bubble.fill")
                            .font(.system(size: 36))
                            .foregroundColor(PSColors.accent)
                    }
                    
                    Text(result.clarifyingQuestion ?? "What would you like to automate?")
                        .font(PSTypography.title3)
                        .foregroundColor(PSColors.textPrimary)
                        .multilineTextAlignment(.center)
                    
                    Text("Help me understand what you're looking for")
                        .font(PSTypography.subheadline)
                        .foregroundColor(PSColors.textSecondary)
                }
                .padding(.top, 24)
                
                // Clarifying options
                if let options = result.clarifyingOptions, !options.isEmpty {
                    VStack(spacing: 10) {
                        ForEach(options) { option in
                            Button(action: {
                                // Re-analyze with the clarified intent
                                Task {
                                    await reanalyzeWithClarification("\(initialPrompt) - \(option.label)")
                                }
                            }) {
                                HStack {
                                    Text(option.label)
                                        .font(PSTypography.body)
                                        .foregroundColor(PSColors.textPrimary)
                                    
                                    Spacer()
                                    
                                    Image(systemName: "chevron.right")
                                        .font(.system(size: 12))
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
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.horizontal)
                }
                
                // Suggested templates
                if let templates = result.suggestedTemplates, !templates.isEmpty {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Or try one of these:")
                            .font(PSTypography.captionBold)
                            .foregroundColor(PSColors.textTertiary)
                            .padding(.horizontal)
                        
                        ForEach(templates) { template in
                            Button(action: {
                                // Navigate to template flow
                                navigateToTemplate(template.id)
                            }) {
                                HStack(spacing: 12) {
                                    Text(template.icon ?? "✨")
                                        .font(.system(size: 24))
                                    
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(template.name)
                                            .font(PSTypography.bodyBold)
                                            .foregroundColor(PSColors.textPrimary)
                                        
                                        Text(template.description)
                                            .font(PSTypography.caption)
                                            .foregroundColor(PSColors.textSecondary)
                                            .lineLimit(2)
                                    }
                                    
                                    Spacer()
                                    
                                    Image(systemName: "arrow.right.circle.fill")
                                        .font(.system(size: 20))
                                        .foregroundColor(PSColors.primary)
                                }
                                .padding()
                                .background(PSColors.primary.opacity(0.05))
                                .cornerRadius(12)
                            }
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal)
                    }
                }
                
                // Try again with different input
                VStack(spacing: 8) {
                    Text("Not what you're looking for?")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                    
                    Button("Try Different Words") {
                        dismiss()
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.primary)
                }
                .padding(.top, 16)
                .padding(.bottom, 32)
            }
        }
    }
    
    // MARK: - Alternatives View (when request isn't feasible)
    
    private func alternativesView(result: APIClient.AnalyzePromptResponse) -> some View {
        ScrollView {
            VStack(spacing: 24) {
                // Header
                VStack(spacing: 12) {
                    ZStack {
                        Circle()
                            .fill(PSColors.accent.opacity(0.15))
                            .frame(width: 80, height: 80)
                        
                        Image(systemName: "lightbulb.fill")
                            .font(.system(size: 36))
                            .foregroundColor(PSColors.accent)
                    }
                    
                    Text("Let's Try Something Else")
                        .font(PSTypography.title3)
                        .foregroundColor(PSColors.textPrimary)
                    
                    Text(result.alternativeReason ?? "That's not something I can automate yet.")
                        .font(PSTypography.subheadline)
                        .foregroundColor(PSColors.textSecondary)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal)
                }
                .padding(.top, 24)
                
                // Suggested alternatives
                if let templates = result.suggestedTemplates, !templates.isEmpty {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Here are some things I CAN do:")
                            .font(PSTypography.captionBold)
                            .foregroundColor(PSColors.textTertiary)
                            .padding(.horizontal)
                        
                        ForEach(templates) { template in
                            Button(action: {
                                navigateToTemplate(template.id)
                            }) {
                                HStack(spacing: 12) {
                                    ZStack {
                                        Circle()
                                            .fill(PSColors.primary.opacity(0.1))
                                            .frame(width: 44, height: 44)
                                        
                                        Text(template.icon ?? "✨")
                                            .font(.system(size: 20))
                                    }
                                    
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(template.name)
                                            .font(PSTypography.bodyBold)
                                            .foregroundColor(PSColors.textPrimary)
                                        
                                        Text(template.description)
                                            .font(PSTypography.caption)
                                            .foregroundColor(PSColors.textSecondary)
                                            .lineLimit(2)
                                    }
                                    
                                    Spacer()
                                    
                                    Image(systemName: "chevron.right")
                                        .font(.system(size: 14))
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
                            .buttonStyle(.plain)
                        }
                        .padding(.horizontal)
                    }
                }
                
                // Desktop hint if available
                if let hint = result.desktopHint {
                    HStack(spacing: 8) {
                        Image(systemName: "desktopcomputer")
                            .font(.system(size: 12))
                        Text(hint)
                            .font(PSTypography.caption)
                    }
                    .foregroundColor(PSColors.textTertiary)
                    .padding(.horizontal)
                }
                
                Button("Try Something Else") {
                    dismiss()
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.primary)
                .padding(.top, 8)
                .padding(.bottom, 32)
            }
        }
    }
    
    // MARK: - Helper Functions
    
    private func reanalyzeWithClarification(_ clarifiedPrompt: String) async {
        isAnalyzing = true
        analysisResult = nil
        
        guard let accessToken = keychain.accessToken else {
            error = "Not logged in"
            isAnalyzing = false
            return
        }
        
        do {
            let result = try await api.analyzePrompt(clarifiedPrompt, accessToken: accessToken)
            withAnimation {
                analysisResult = result
                
                // Check for template match
                if result.matchedTemplateId != nil {
                    showingTemplateMatch = true
                }
            }
        } catch {
            self.error = "Couldn't analyze your request. Please try again."
        }
        
        isAnalyzing = false
    }
    
    private func navigateToTemplate(_ templateId: String) {
        // Dismiss and let parent navigate to template
        // For now, just dismiss - in future could use a callback
        dismiss()
    }
    
    // MARK: - Unsupported View
    
    private func unsupportedView(reason: String?, hint: String?) -> some View {
        VStack(spacing: 24) {
            Spacer()
            
            Image(systemName: "slider.horizontal.3")
                .font(.system(size: 60))
                .foregroundColor(PSColors.accent)
            
            Text("This Needs More Control")
                .font(PSTypography.title2)
                .foregroundColor(PSColors.textPrimary)
            
            Text(reason ?? "This automation is too complex for mobile.")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
            
            if let hint = hint {
                Text(hint)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
            }
            
            // Show alternatives if available
            if let result = analysisResult, let templates = result.suggestedTemplates, !templates.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Try these instead:")
                        .font(PSTypography.captionBold)
                        .foregroundColor(PSColors.textTertiary)
                    
                    ForEach(templates) { template in
                        Button(action: { navigateToTemplate(template.id) }) {
                            HStack(spacing: 8) {
                                Text(template.icon ?? "✨")
                                Text(template.name)
                                    .font(PSTypography.body)
                                Spacer()
                                Image(systemName: "chevron.right")
                                    .font(.system(size: 12))
                            }
                            .foregroundColor(PSColors.textPrimary)
                            .padding()
                            .background(PSColors.cardBackground)
                            .cornerRadius(10)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal)
            }
            
            Spacer()
            
            Button(action: {
                // TODO: Open full builder
                dismiss()
            }) {
                HStack {
                    Image(systemName: "wand.and.stars")
                    Text("Build Custom Automation")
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
            .padding(.horizontal)
            
            Button("Go Back") {
                dismiss()
            }
            .font(PSTypography.button)
            .foregroundColor(PSColors.textSecondary)
            .padding(.bottom, 32)
        }
    }
    
    // MARK: - Template Match View
    
    private func templateMatchView(templateName: String, suggestion: String?) -> some View {
        VStack(spacing: 24) {
            Spacer()
            
            Image(systemName: "sparkles")
                .font(.system(size: 50))
                .foregroundColor(PSColors.primary)
            
            Text("Found a Match!")
                .font(PSTypography.title2)
                .foregroundColor(PSColors.textPrimary)
            
            Text(suggestion ?? "This sounds like \"\(templateName)\"")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
            
            Spacer()
            
            VStack(spacing: 12) {
                Button(action: {
                    showingTemplateMatch = false
                }) {
                    Text("Use \"\(templateName)\"")
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                }
                
                Button(action: {
                    // Continue with AI-generated flow instead
                    showingTemplateMatch = false
                }) {
                    Text("Create Custom Instead")
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.textSecondary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                }
            }
            .padding(.horizontal)
            .padding(.bottom, 32)
        }
    }
    
    // MARK: - Prompt Flow View
    
    private func promptFlowView(result: APIClient.AnalyzePromptResponse) -> some View {
        let prompts = result.prompts ?? []
        let isLastPrompt = currentPromptIndex >= prompts.count - 1
        
        return VStack(spacing: 0) {
            // Progress
            if prompts.count > 1 {
                HStack(spacing: 8) {
                    ForEach(0..<prompts.count, id: \.self) { index in
                        Capsule()
                            .fill(index <= currentPromptIndex ? PSColors.primary : PSColors.cardBorder)
                            .frame(height: 4)
                    }
                }
                .padding(.horizontal)
                .padding(.top)
            }
            
            ScrollView {
                VStack(spacing: 24) {
                    if currentPromptIndex < prompts.count {
                        promptCard(for: prompts[currentPromptIndex], totalCount: prompts.count)
                            .transition(.asymmetric(
                                insertion: .move(edge: .trailing).combined(with: .opacity),
                                removal: .move(edge: .leading).combined(with: .opacity)
                            ))
                            .id(currentPromptIndex)
                    }
                    
                    if let error = error {
                        Text(error)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.error)
                            .padding()
                    }
                }
                .padding()
            }
            
            // Persistent "Create Prophecy" button at bottom
            if isLastPrompt && !isCreating {
                VStack(spacing: 0) {
                    Divider()
                        .background(PSColors.cardBorder)
                    
                    Button(action: {
                        Task {
                            await createProphecy()
                        }
                    }) {
                        HStack(spacing: 8) {
                            Image(systemName: "sparkles")
                                .font(.system(size: 18))
                            Text("Create Prophecy")
                                .font(PSTypography.headline)
                        }
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                    }
                    .padding(.horizontal)
                    .padding(.vertical, 12)
                    .background(PSColors.background)
                }
            } else if isCreating {
                VStack(spacing: 0) {
                    Divider()
                        .background(PSColors.cardBorder)
                    
                    HStack(spacing: 12) {
                        ProgressView()
                            .tint(PSColors.primary)
                        Text("Creating your prophecy...")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.background)
                }
            }
        }
    }
    
    private func promptCard(for prompt: APIClient.GeneratedPrompt, totalCount: Int) -> some View {
        SmartPromptCard(
            icon: iconForPromptType(prompt.type),
            title: prompt.label,
            content: {
                promptContent(for: prompt)
            },
            primaryAction: (
                currentPromptIndex < totalCount - 1 ? "Continue" : "Next",
                {
                    if currentPromptIndex < totalCount - 1 {
                        withAnimation(.spring(response: 0.3)) {
                            currentPromptIndex += 1
                        }
                    }
                    // Note: Create button is now persistent at bottom, so this just moves to next
                }
            ),
            isLoading: false,
            secondaryAction: currentPromptIndex > 0 ? ("Back", {
                withAnimation(.spring(response: 0.3)) {
                    currentPromptIndex -= 1
                }
            }) : nil
        )
    }
    
    @ViewBuilder
    private func promptContent(for prompt: APIClient.GeneratedPrompt) -> some View {
        switch prompt.type {
        case "email":
            PSEmailField(
                placeholder: prompt.placeholder ?? "Email address",
                text: binding(for: prompt.id, default: prompt.defaultValue)
            )
            
        case "phone":
            PSPhoneField(
                placeholder: prompt.placeholder ?? "Phone number",
                text: binding(for: prompt.id, default: prompt.defaultValue)
            )
            
        case "select":
            if let options = prompt.options {
                VStack(spacing: 12) {
                    ForEach(options, id: \.value) { option in
                        Button(action: { promptValues[prompt.id] = option.value }) {
                            HStack {
                                Image(systemName: promptValues[prompt.id] == option.value ? "circle.fill" : "circle")
                                    .foregroundColor(promptValues[prompt.id] == option.value ? PSColors.primary : PSColors.textSecondary)
                                    .font(.system(size: 18))
                                
                                Text(option.label)
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                Spacer()
                            }
                            .padding(.vertical, 8)
                        }
                    }
                }
            }
            
        case "delivery_channels":
            DeliveryChannelSelector(
                selectedChannels: deliveryChannelsBinding(for: prompt.id, default: prompt.defaultValue)
            )
            
        case "ai_tone":
            AIToneCustomizer(
                selectedTone: binding(for: prompt.id, default: prompt.defaultValue),
                examples: binding(for: "\(prompt.id)_examples", default: nil),
                toneOptions: prompt.toneOptions?.map { ($0.value, $0.label, $0.emoji ?? "✨") },
                allowExamples: prompt.allowExamples,
                examplesPlaceholder: prompt.examplesPlaceholder
            )
            
        case "data_source":
            DataSourceSelector(
                label: prompt.label,
                dataType: prompt.dataType ?? "unknown",
                options: prompt.dataSourceOptions ?? [],
                selectedSourceId: binding(for: prompt.id, default: prompt.defaultValue),
                manualEntries: manualEntriesBinding(for: prompt.id)
            )
            
        case "city", "location":
            CityLocationField(
                text: binding(for: prompt.id, default: prompt.defaultValue),
                placeholder: prompt.placeholder ?? "Enter city name"
            )
            
        case "address":
            AddressField(
                text: binding(for: prompt.id, default: prompt.defaultValue),
                placeholder: prompt.placeholder ?? "Enter address"
            )
            
        case "time", "schedule":
            TimePickerView(
                selectedTime: timeBindingForPrompt(for: prompt.id, default: prompt.defaultValue),
                label: prompt.placeholder ?? "Select time"
            )
            
        case "date":
            DatePickerField(
                selectedDate: dateBindingForPrompt(for: prompt.id, default: prompt.defaultValue),
                label: prompt.placeholder ?? "Select date"
            )
            
        case "datetime":
            DateTimePickerField(
                selectedDateTime: dateTimeBindingForPrompt(for: prompt.id, default: prompt.defaultValue),
                label: prompt.placeholder ?? "Select date and time"
            )
            
        case "number", "currency", "price":
            NumberField(
                text: binding(for: prompt.id, default: prompt.defaultValue),
                placeholder: prompt.placeholder ?? "Enter amount",
                isCurrency: prompt.type == "currency" || prompt.type == "price"
            )
            
        default:
            PSTextField(
                placeholder: prompt.placeholder ?? "",
                text: binding(for: prompt.id, default: prompt.defaultValue)
            )
        }
    }
    
    private func binding(for promptId: String, default defaultValue: String?) -> Binding<String> {
        // Initialize with default if not already set
        if promptValues[promptId] == nil && defaultValue != nil {
            DispatchQueue.main.async {
                promptValues[promptId] = defaultValue
            }
        }
        
        return Binding(
            get: { promptValues[promptId] ?? defaultValue ?? "" },
            set: { promptValues[promptId] = $0 }
        )
    }
    
    private func deliveryChannelsBinding(for promptId: String, default defaultValue: String?) -> Binding<Set<String>> {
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
    
    // For data sources with manual entry, store entries as JSON
    private func manualEntriesBinding(for promptId: String) -> Binding<[[String: String]]> {
        Binding(
            get: {
                let key = "\(promptId)_manual_entries"
                guard let jsonString = promptValues[key],
                      let data = jsonString.data(using: .utf8),
                      let entries = try? JSONDecoder().decode([[String: String]].self, from: data) else {
                    return []
                }
                return entries
            },
            set: { entries in
                let key = "\(promptId)_manual_entries"
                if let data = try? JSONEncoder().encode(entries),
                   let jsonString = String(data: data, encoding: .utf8) {
                    promptValues[key] = jsonString
                }
            }
        )
    }
    
    private func iconForPromptType(_ type: String) -> String {
        switch type {
        case "email": return "envelope.fill"
        case "phone": return "phone.fill"
        case "schedule", "select", "time": return "clock.fill"
        case "date": return "calendar"
        case "datetime": return "calendar.badge.clock"
        case "city", "location": return "location.fill"
        case "address": return "mappin.and.ellipse"
        case "number", "currency", "price": return "number"
        case "text": return "text.cursor"
        case "delivery_channels": return "bell.badge.fill"
        case "data_source": return "tray.and.arrow.down.fill"
        case "ai_tone": return "wand.and.stars"
        default: return "questionmark.circle.fill"
        }
    }
    
    // Date binding for prompt values
    private func dateBindingForPrompt(for promptId: String, default defaultValue: String?) -> Binding<Date> {
        Binding(
            get: {
                let dateString = promptValues[promptId] ?? defaultValue ?? ""
                return parseDateString(dateString) ?? Date()
            },
            set: { date in
                let formatter = DateFormatter()
                formatter.dateFormat = "yyyy-MM-dd"
                promptValues[promptId] = formatter.string(from: date)
            }
        )
    }
    
    private func dateTimeBindingForPrompt(for promptId: String, default defaultValue: String?) -> Binding<Date> {
        Binding(
            get: {
                let dateString = promptValues[promptId] ?? defaultValue ?? ""
                return parseDateTimeString(dateString) ?? Date()
            },
            set: { date in
                let formatter = ISO8601DateFormatter()
                promptValues[promptId] = formatter.string(from: date)
            }
        )
    }
    
    private func timeBindingForPrompt(for promptId: String, default defaultValue: String?) -> Binding<Date> {
        Binding(
            get: {
                let timeString = promptValues[promptId] ?? defaultValue ?? "08:00"
                return parseTimeString(timeString) ?? Calendar.current.date(bySettingHour: 8, minute: 0, second: 0, of: Date())!
            },
            set: { date in
                let formatter = DateFormatter()
                formatter.dateFormat = "HH:mm"
                promptValues[promptId] = formatter.string(from: date)
            }
        )
    }
    
    private func parseTimeString(_ timeStr: String) -> Date? {
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm"
        if let date = formatter.date(from: timeStr) {
            // Combine with today's date
            let calendar = Calendar.current
            let components = calendar.dateComponents([.hour, .minute], from: date)
            return calendar.date(bySettingHour: components.hour ?? 8, minute: components.minute ?? 0, second: 0, of: Date())
        }
        return nil
    }
    
    private func parseDateString(_ dateStr: String) -> Date? {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.date(from: dateStr)
    }
    
    private func parseDateTimeString(_ dateStr: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        return formatter.date(from: dateStr)
    }
    
    // MARK: - API Calls
    
    private func analyzePrompt() async {
        guard let accessToken = keychain.accessToken else {
            error = "Not authenticated"
            isAnalyzing = false
            return
        }
        
        do {
            let result = try await api.analyzePrompt(initialPrompt, accessToken: accessToken)
            analysisResult = result
            
            // Pre-fill default values
            if let prompts = result.prompts {
                for prompt in prompts {
                    if let defaultValue = prompt.defaultValue {
                        promptValues[prompt.id] = defaultValue
                    }
                }
            }
            
            // Show template match dialog if applicable
            if result.matchedTemplateId != nil {
                showingTemplateMatch = true
            }
        } catch {
            self.error = "Failed to analyze: \(error.localizedDescription)"
        }
        
        isAnalyzing = false
    }
    
    private func createProphecy() async {
        guard let result = analysisResult,
              let prophecyPreview = result.prophecyPreview,
              let accessToken = keychain.accessToken else {
            return
        }
        
        isCreating = true
        error = nil
        
        // Use the currently selected workspace
        let workspaceId = AuthManager.shared.currentWorkspaceId
        
        // Extract schedule from user's prompt values (check common schedule-related prompt IDs)
        let userSchedule = extractScheduleFromPromptValues()
        
        do {
            // If matched a template, use template creation
            if let templateId = result.matchedTemplateId {
                let response = try await api.createProphecyFromTemplate(
                    templateId: templateId,
                    values: promptValues,
                    workspaceId: workspaceId,
                    accessToken: accessToken
                )
                createdProphecyName = response.name
                createdProphecyId = response.id
            } else {
                // Use AI-generated creation with workflow steps from analysis
                // Convert prompts to dictionary format for storage (enables sharing)
                let promptsForStorage: [[String: Any]]? = result.prompts?.map { prompt in
                    var dict: [String: Any] = [
                        "id": prompt.id,
                        "type": prompt.type,
                        "label": prompt.label,
                        "required": prompt.required
                    ]
                    if let placeholder = prompt.placeholder { dict["placeholder"] = placeholder }
                    if let defaultValue = prompt.defaultValue { dict["defaultValue"] = defaultValue }
                    if let options = prompt.options {
                        dict["options"] = options.map { ["value": $0.value, "label": $0.label] }
                    }
                    if let toneOptions = prompt.toneOptions {
                        dict["toneOptions"] = toneOptions.map { 
                            ["value": $0.value, "label": $0.label, "emoji": $0.emoji ?? ""]
                        }
                    }
                    if let allowExamples = prompt.allowExamples { dict["allowExamples"] = allowExamples }
                    if let dataType = prompt.dataType { dict["dataType"] = dataType }
                    return dict
                }
                
                let response = try await api.createProphecy(
                    name: prophecyPreview.name,
                    description: prophecyPreview.description,
                    values: promptValues,
                    schedule: userSchedule ?? prophecyPreview.schedule,
                    icon: prophecyPreview.icon,
                    sfSymbol: prophecyPreview.sfSymbol,
                    workspaceId: workspaceId,
                    workflowSteps: result.workflowSteps, // Pass AI-designed workflow
                    prompts: promptsForStorage, // Store prompts for sharing
                    accessToken: accessToken
                )
                createdProphecyName = response.name
                createdProphecyId = response.id
            }
            
            // Refresh prophecies
            await ProphecyManager.shared.fetchProphecies()
            
            withAnimation(.spring(response: 0.4)) {
                showingSuccess = true
            }
        } catch {
            self.error = error.localizedDescription
        }
        
        isCreating = false
    }
    
    /// Extract schedule/cron value from user's prompt values
    /// Checks common schedule-related prompt IDs that the AI might generate
    private func extractScheduleFromPromptValues() -> String? {
        // Check common schedule-related prompt IDs
        let scheduleKeys = ["schedule", "time", "when", "frequency", "cron", "run_schedule", "timing"]
        
        for key in scheduleKeys {
            if let value = promptValues[key], !value.isEmpty {
                return value
            }
        }
        
        // Also check prompts from analysis result for type "schedule" or "select" with schedule-like content
        if let prompts = analysisResult?.prompts {
            for prompt in prompts {
                if prompt.type == "schedule" || prompt.type == "select" {
                    if let value = promptValues[prompt.id], !value.isEmpty {
                        // Check if this looks like a cron expression or schedule value
                        if value.contains("*") || value.contains("0 ") || 
                           value.lowercased().contains("daily") || 
                           value.lowercased().contains("weekly") ||
                           value.lowercased().contains("morning") ||
                           value.lowercased().contains("evening") {
                            return value
                        }
                    }
                }
            }
        }
        
        return nil
    }
}

// MARK: - Data Source Selector

struct DataSourceSelector: View {
    let label: String
    let dataType: String
    let options: [APIClient.GeneratedPrompt.DataSourceOption]
    @Binding var selectedSourceId: String
    @Binding var manualEntries: [[String: String]]
    
    @StateObject private var oauthManager = OAuthManager.shared
    @State private var showingManualEntry = false
    @State private var currentManualEntry: [String: String] = [:]
    @State private var isConnecting = false
    @State private var connectionError: String?
    
    var selectedOption: APIClient.GeneratedPrompt.DataSourceOption? {
        options.first(where: { $0.id == selectedSourceId })
    }
    
    var body: some View {
        VStack(spacing: 16) {
            // Source options
            ForEach(options) { option in
                DataSourceOptionCard(
                    option: option,
                    isSelected: selectedSourceId == option.id,
                    isConnected: isIntegrationConnected(option),
                    isConnecting: isConnecting && selectedSourceId == option.id,
                    onSelect: {
                        selectedSourceId = option.id
                        // If manual, show entry UI
                        if option.type == "manual" && option.manualEntryConfig != nil {
                            showingManualEntry = true
                        }
                    },
                    onConnect: {
                        Task {
                            await connectIntegration(option)
                        }
                    }
                )
            }
            
            // Connection error
            if let error = connectionError {
                HStack(spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.system(size: 14))
                    Text(error)
                        .font(PSTypography.caption)
                }
                .foregroundColor(.red)
                .padding(12)
                .background(Color.red.opacity(0.1))
                .cornerRadius(10)
            }
            
            // Manual entries display
            if let option = selectedOption,
               option.type == "manual",
               let config = option.manualEntryConfig,
               !manualEntries.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Added \(config.itemLabel)s:")
                        .font(PSTypography.captionBold)
                        .foregroundColor(PSColors.textTertiary)
                    
                    ForEach(manualEntries.indices, id: \.self) { index in
                        ManualEntryRow(
                            entry: manualEntries[index],
                            fields: config.fields,
                            onDelete: {
                                manualEntries.remove(at: index)
                            }
                        )
                    }
                    
                    if config.allowMultiple {
                        Button(action: { showingManualEntry = true }) {
                            HStack(spacing: 6) {
                                Image(systemName: "plus.circle.fill")
                                Text("Add Another \(config.itemLabel.capitalized)")
                            }
                            .font(PSTypography.buttonSmall)
                            .foregroundColor(PSColors.primary)
                        }
                        .padding(.top, 4)
                    }
                }
                .padding(.top, 8)
            }
        }
        .sheet(isPresented: $showingManualEntry) {
            if let option = selectedOption,
               let config = option.manualEntryConfig {
                ManualEntrySheet(
                    config: config,
                    entry: $currentManualEntry,
                    onSave: { entry in
                        manualEntries.append(entry)
                        currentManualEntry = [:]
                        showingManualEntry = false
                    },
                    onCancel: {
                        currentManualEntry = [:]
                        showingManualEntry = false
                    }
                )
            }
        }
        .onAppear {
            // Refresh connected integrations
            Task {
                await oauthManager.fetchIntegrations()
            }
        }
    }
    
    private func isIntegrationConnected(_ option: APIClient.GeneratedPrompt.DataSourceOption) -> Bool {
        // First check if API already told us it's connected
        if option.isConnected == true {
            return true
        }
        
        // Fall back to checking OAuthManager's cached state
        guard option.type == "integration" else { return false }
        
        // Check by oauthProvider first, then integrationId
        if let oauthProvider = option.oauthProvider {
            if oauthManager.isConnected(provider: oauthProvider) {
                return true
            }
        }
        if let integrationId = option.integrationId {
            return oauthManager.isConnected(provider: integrationId)
        }
        return false
    }
    
    private func connectIntegration(_ option: APIClient.GeneratedPrompt.DataSourceOption) async {
        // Use oauthProvider for OAuth flow, fall back to integrationId
        let provider = option.oauthProvider ?? option.integrationId
        guard let provider = provider else { return }
        
        isConnecting = true
        connectionError = nil
        selectedSourceId = option.id
        
        do {
            let result = try await oauthManager.startOAuth(provider: provider)
            
            switch result {
            case .success(_, _, _):
                // Refresh integrations to update connected state
                await oauthManager.fetchIntegrations()
                connectionError = nil
            case .cancelled:
                connectionError = nil
            case .error(let message):
                connectionError = message
            }
        } catch {
            connectionError = "Connection failed: \(error.localizedDescription)"
        }
        
        isConnecting = false
    }
}

// MARK: - Data Source Option Card

struct DataSourceOptionCard: View {
    let option: APIClient.GeneratedPrompt.DataSourceOption
    let isSelected: Bool
    let isConnected: Bool
    let isConnecting: Bool
    let onSelect: () -> Void
    let onConnect: () -> Void
    
    // Whether this option needs OAuth connection
    var needsConnection: Bool {
        option.type == "integration" && option.requiresSetup && !isConnected
    }
    
    var body: some View {
        Button(action: {
            if needsConnection {
                // If needs connection, trigger OAuth
                onConnect()
            } else {
                onSelect()
            }
        }) {
            HStack(spacing: 14) {
                // Icon
                ZStack {
                    Circle()
                        .fill(isSelected ? PSColors.primary.opacity(0.15) : PSColors.background)
                        .frame(width: 44, height: 44)
                    
                    if isConnecting {
                        ProgressView()
                            .scaleEffect(0.8)
                    } else {
                        Text(option.icon)
                            .font(.system(size: 20))
                    }
                }
                
                // Label and description
                VStack(alignment: .leading, spacing: 2) {
                    HStack {
                        Text(option.label)
                            .font(PSTypography.bodyBold)
                            .foregroundColor(PSColors.textPrimary)
                        
                        if isConnected {
                            Text("Connected")
                                .font(.system(size: 9, weight: .semibold))
                                .foregroundColor(PSColors.primary)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(PSColors.primary.opacity(0.15))
                                .cornerRadius(4)
                        } else if needsConnection {
                            Text("Tap to Connect")
                                .font(.system(size: 9, weight: .semibold))
                                .foregroundColor(PSColors.accent)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(PSColors.accent.opacity(0.15))
                                .cornerRadius(4)
                        }
                    }
                    
                    if let desc = option.description {
                        Text(needsConnection ? "Sign in to connect" : desc)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
                
                Spacer()
                
                // Selection indicator or connect button
                if needsConnection {
                    Image(systemName: "arrow.right.circle.fill")
                        .font(.system(size: 22))
                        .foregroundColor(PSColors.accent)
                } else {
                    Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                        .font(.system(size: 22))
                        .foregroundColor(isSelected ? PSColors.primary : PSColors.cardBorder)
                }
            }
            .padding(14)
            .background(isSelected ? PSColors.primary.opacity(0.05) : PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(isSelected ? PSColors.primary : (needsConnection ? PSColors.accent : PSColors.cardBorder), lineWidth: isSelected ? 2 : 1)
            )
        }
        .buttonStyle(.plain)
        .disabled(isConnecting)
    }
}

// MARK: - Manual Entry Row

struct ManualEntryRow: View {
    let entry: [String: String]
    let fields: [APIClient.GeneratedPrompt.DataSourceOption.ManualEntryConfig.ManualField]
    let onDelete: () -> Void
    
    var displayText: String {
        // Show the first field value, or combine name-like fields
        if let name = entry["name"] {
            if let date = entry["date"] {
                return "\(name) - \(date)"
            }
            return name
        }
        // Just show first value
        return entry.values.first ?? "Entry"
    }
    
    var body: some View {
        HStack {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 14))
                .foregroundColor(PSColors.primary)
            
            Text(displayText)
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
            
            Spacer()
            
            Button(action: onDelete) {
                Image(systemName: "xmark.circle.fill")
                    .font(.system(size: 18))
                    .foregroundColor(PSColors.textTertiary)
            }
        }
        .padding(12)
        .background(PSColors.background)
        .cornerRadius(8)
    }
}

// MARK: - Manual Entry Sheet

struct ManualEntrySheet: View {
    let config: APIClient.GeneratedPrompt.DataSourceOption.ManualEntryConfig
    @Binding var entry: [String: String]
    let onSave: ([String: String]) -> Void
    let onCancel: () -> Void
    
    @FocusState private var focusedFieldId: String?
    
    var isValid: Bool {
        // Check all fields have values
        config.fields.allSatisfy { field in
            let value = entry[field.id] ?? ""
            return !value.isEmpty
        }
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                ScrollView {
                    VStack(spacing: 20) {
                        ForEach(config.fields) { field in
                            VStack(alignment: .leading, spacing: 8) {
                                Text(field.label)
                                    .font(PSTypography.captionBold)
                                    .foregroundColor(PSColors.textTertiary)
                                
                                fieldInput(for: field)
                            }
                        }
                    }
                    .padding()
                }
            }
            .navigationTitle("Add \(config.itemLabel.capitalized)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancel", action: onCancel)
                        .foregroundColor(PSColors.textSecondary)
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Add") {
                        onSave(entry)
                    }
                    .font(.system(.body, weight: .semibold))
                    .foregroundColor(isValid ? PSColors.primary : PSColors.textTertiary)
                    .disabled(!isValid)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
    }
    
    @ViewBuilder
    private func fieldInput(for field: APIClient.GeneratedPrompt.DataSourceOption.ManualEntryConfig.ManualField) -> some View {
        let binding = Binding(
            get: { entry[field.id] ?? "" },
            set: { entry[field.id] = $0 }
        )
        
        switch field.type {
        case "date":
            DatePicker(
                "",
                selection: dateBinding(for: field.id),
                displayedComponents: .date
            )
            .datePickerStyle(.graphical)
            .labelsHidden()
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            
        case "datetime":
            DatePicker(
                "",
                selection: dateBinding(for: field.id),
                displayedComponents: [.date, .hourAndMinute]
            )
            .datePickerStyle(.graphical)
            .labelsHidden()
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            
        case "email":
            PSEmailField(
                placeholder: field.placeholder ?? "Email",
                text: binding
            )
            
        case "phone":
            PSPhoneField(
                placeholder: field.placeholder ?? "Phone",
                text: binding
            )
            
        case "city", "location":
            CityLocationField(
                text: binding,
                placeholder: field.placeholder ?? "Enter city"
            )
            
        case "address":
            AddressField(
                text: binding,
                placeholder: field.placeholder ?? "Enter address"
            )
            
        case "number", "currency", "price":
            NumberField(
                text: binding,
                placeholder: field.placeholder ?? "Enter amount",
                isCurrency: field.type == "currency" || field.type == "price"
            )
            
        default: // text
            PSTextField(
                placeholder: field.placeholder ?? "",
                text: binding
            )
        }
    }
    
    private func dateBinding(for fieldId: String) -> Binding<Date> {
        Binding(
            get: {
                if let dateString = entry[fieldId],
                   let date = ISO8601DateFormatter().date(from: dateString) {
                    return date
                }
                return Date()
            },
            set: { newDate in
                let formatter = DateFormatter()
                formatter.dateStyle = .medium
                entry[fieldId] = formatter.string(from: newDate)
            }
        )
    }
}

#Preview {
    NaturalLanguageFlowView(initialPrompt: "Send me an email every morning with weather and outfit suggestions")
        .environmentObject(AppState())
}

