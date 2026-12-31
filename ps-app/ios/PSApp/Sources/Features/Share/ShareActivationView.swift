import SwiftUI

/// View shown when activating a shared prophecy
/// Instead of cloning, this opens the creation flow so users fill in their own values
struct ShareActivationView: View {
    let preview: DeepLinkManager.SharePreview
    let onDismiss: () -> Void
    
    @State private var showingCreationFlow = false
    
    @EnvironmentObject var authManager: AuthManager
    @EnvironmentObject var appState: AppState
    
    private let deepLinkManager = DeepLinkManager.shared
    
    // Get emoji icon from preview or based on sf symbol
    private var emoji: String {
        if let icon = preview.icon, !icon.isEmpty {
            return icon
        }
        let map: [String: String] = [
            "message.fill": "💬",
            "gift.fill": "🎂",
            "envelope.fill": "✉️",
            "cloud.sun.fill": "☀️",
            "creditcard.fill": "💳",
            "eye.fill": "👁️",
            "chart.line.uptrend.xyaxis": "📈",
            "music.note": "🎵",
            "wand.and.stars": "🔮",
        ]
        return map[preview.sfSymbol] ?? "🔮"
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if !authManager.isAuthenticated {
                    loginRequiredView
                } else {
                    previewView
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarTrailing) {
                    Button("Cancel") {
                        onDismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
            .fullScreenCover(isPresented: $showingCreationFlow) {
                // Launch the creation flow with the template
                if let templateId = preview.templateId {
                    SharedProphecyCreationFlow(
                        templateId: templateId,
                        prophecyName: preview.name,
                        shareId: preview.id,
                        onComplete: {
                            showingCreationFlow = false
                            onDismiss()
                        },
                        onCancel: {
                            showingCreationFlow = false
                        }
                    )
                } else if preview.isAIGenerated, let prompts = preview.prompts, !prompts.isEmpty {
                    // For AI-generated with stored prompts, use dynamic flow
                    SharedDynamicPromptFlow(
                        prophecyName: preview.name,
                        prophecyDescription: preview.description,
                        prompts: prompts,
                        icon: preview.icon,
                        shareId: preview.id,
                        onComplete: {
                            showingCreationFlow = false
                            onDismiss()
                        },
                        onCancel: {
                            showingCreationFlow = false
                        }
                    )
                } else {
                    // For non-template prophecies without prompts, use natural language flow
                    SharedNaturalLanguageFlow(
                        prophecyName: preview.name,
                        prophecyDescription: preview.description,
                        shareId: preview.id,
                        onComplete: {
                            showingCreationFlow = false
                            onDismiss()
                        },
                        onCancel: {
                            showingCreationFlow = false
                        }
                    )
                }
            }
        }
    }
    
    // MARK: - Preview View
    
    private var previewView: some View {
        VStack(spacing: 24) {
            Spacer()
            
            // Preview Card
            VStack(spacing: 20) {
                // Icon
                Text(emoji)
                    .font(.system(size: 80))
                
                // Title
                Text(preview.name)
                    .font(PSTypography.largeTitle)
                    .foregroundColor(PSColors.textPrimary)
                    .multilineTextAlignment(.center)
                
                // Description
                Text(preview.description)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
                
                // Shared by
                HStack(spacing: 4) {
                    Text("Shared by")
                        .foregroundColor(PSColors.textTertiary)
                    Text("@\(preview.sharedBy)")
                        .foregroundColor(PSColors.primary)
                }
                .font(PSTypography.caption)
                
                // Usage count
                if preview.usageCount > 0 {
                    Text("\(preview.usageCount) \(preview.usageCount == 1 ? "person has" : "people have") set this up")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                }
                
                // Note about setup
                HStack(spacing: 6) {
                    Image(systemName: "info.circle.fill")
                        .foregroundColor(PSColors.info)
                    Text("You'll customize it with your own details")
                        .foregroundColor(PSColors.textSecondary)
                }
                .font(PSTypography.caption)
                .padding(.top, 8)
            }
            .padding(.horizontal, 32)
            
            Spacer()
            
            // Actions
            VStack(spacing: 12) {
                Button(action: {
                    // Record the activation for metrics/notifications
                    Task {
                        await deepLinkManager.recordShareActivation(shareId: preview.id)
                    }
                    showingCreationFlow = true
                }) {
                    HStack {
                        Image(systemName: "wand.and.stars")
                        Text("Set Up My Version")
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.primary)
                    .cornerRadius(12)
                }
            }
            .padding()
        }
    }
    
    // MARK: - Login Required View
    
    private var loginRequiredView: some View {
        VStack(spacing: 24) {
            Spacer()
            
            // Preview Card (smaller)
            VStack(spacing: 12) {
                Text(emoji)
                    .font(.system(size: 60))
                
                Text(preview.name)
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.textPrimary)
                    .multilineTextAlignment(.center)
                
                Text(preview.description)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal, 32)
            
            // Login prompt
            VStack(spacing: 8) {
                Text("Sign in to set this up")
                    .font(PSTypography.headline)
                    .foregroundColor(PSColors.textPrimary)
                
                Text("Create a free account to customize \"\(preview.name)\" with your own details.")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal, 32)
            
            Spacer()
            
            // Actions
            VStack(spacing: 12) {
                NavigationLink(destination: RegisterView()) {
                    Text("Create Free Account")
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                }
                
                NavigationLink(destination: LoginView()) {
                    Text("Sign In")
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.primary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(PSColors.primary, lineWidth: 1)
                        )
                }
            }
            .padding()
        }
    }
}

// MARK: - Shared Prophecy Creation Flow

/// Wraps SmartPromptFlowView for shared prophecy creation
struct SharedProphecyCreationFlow: View {
    let templateId: String
    let prophecyName: String
    let shareId: String
    let onComplete: () -> Void
    let onCancel: () -> Void
    
    @State private var template: ProphecyTemplate?
    @State private var isLoading = true
    
    private let templateManager = TemplateManager.shared
    
    var body: some View {
        Group {
            if isLoading {
                ZStack {
                    PSColors.background.ignoresSafeArea()
                    ProgressView()
                        .tint(PSColors.primary)
                }
            } else if let template = template {
                SmartPromptFlowView(template: template)
            } else {
                // Fallback if template not found
                VStack(spacing: 16) {
                    Text("😕")
                        .font(.system(size: 60))
                    Text("Template not found")
                        .font(PSTypography.title2)
                        .foregroundColor(PSColors.textPrimary)
                    Text("This prophecy uses a custom template that couldn't be loaded.")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                        .multilineTextAlignment(.center)
                    Button("Close") {
                        onCancel()
                    }
                    .foregroundColor(PSColors.primary)
                }
                .padding()
            }
        }
        .task {
            await loadTemplate()
        }
    }
    
    private func loadTemplate() async {
        // Try to get template detail from API
        if let detail = await templateManager.getTemplateDetail(id: templateId) {
            // Convert API detail to ProphecyTemplate
            let category = TemplateCategory(rawValue: detail.category) ?? .daily
            let prompts: [TemplatePrompt] = detail.prompts.compactMap { apiPrompt in
                guard let promptType = TemplatePrompt.PromptType(rawValue: apiPrompt.type) else {
                    return nil
                }
                let options: [TemplatePrompt.PromptOption]? = apiPrompt.options?.map { 
                    TemplatePrompt.PromptOption(value: $0.value, label: $0.label)
                }
                return TemplatePrompt(
                    id: apiPrompt.id,
                    type: promptType,
                    label: apiPrompt.label,
                    placeholder: apiPrompt.placeholder,
                    required: apiPrompt.required,
                    defaultValue: apiPrompt.defaultValue,
                    options: options
                )
            }
            
            template = ProphecyTemplate(
                id: detail.id,
                name: detail.name,
                description: detail.description,
                category: category,
                icon: "🔮",
                prompts: prompts
            )
        }
        
        // If not found, create a basic template from the name
        if template == nil {
            template = ProphecyTemplate(
                id: templateId,
                name: prophecyName,
                description: "Shared prophecy",
                category: .daily,
                icon: "🔮",
                prompts: []
            )
        }
        
        isLoading = false
    }
}

/// Fallback for non-template shared prophecies
struct SharedNaturalLanguageFlow: View {
    let prophecyName: String
    let prophecyDescription: String
    let shareId: String
    let onComplete: () -> Void
    let onCancel: () -> Void
    
    @Environment(\.dismiss) private var dismiss
    
    var body: some View {
        NavigationStack {
            CreateProphecyView(initialPrompt: prophecyDescription.isEmpty ? prophecyName : prophecyDescription)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .navigationBarLeading) {
                        Button("Cancel") {
                            onCancel()
                        }
                        .foregroundColor(PSColors.textSecondary)
                    }
                }
        }
    }
}

/// Dynamic flow for AI-generated prophecies with stored prompts
struct SharedDynamicPromptFlow: View {
    let prophecyName: String
    let prophecyDescription: String
    let prompts: [APIClient.SharePrompt]
    let icon: String?
    let shareId: String
    let onComplete: () -> Void
    let onCancel: () -> Void
    
    @State private var currentStep = 0
    @State private var promptValues: [String: String] = [:]
    @State private var isCreating = false
    @State private var showSuccess = false
    @State private var error: String?
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background.ignoresSafeArea()
                
                if showSuccess {
                    successView
                } else {
                    promptFlowView
                }
            }
            .navigationTitle(prophecyName)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancel") {
                        onCancel()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
        }
    }
    
    private var promptFlowView: some View {
        VStack(spacing: 0) {
            // Progress
            ProgressView(value: Double(currentStep + 1), total: Double(prompts.count + 1))
                .tint(PSColors.primary)
                .padding(.horizontal)
                .padding(.top, 8)
            
            ScrollView {
                VStack(spacing: 24) {
                    // Icon and intro
                    VStack(spacing: 12) {
                        Text(icon ?? "🔮")
                            .font(.system(size: 60))
                        
                        Text(prophecyDescription)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .multilineTextAlignment(.center)
                    }
                    .padding(.top, 20)
                    
                    // Current prompt
                    if currentStep < prompts.count {
                        promptCard(for: prompts[currentStep])
                    }
                }
                .padding()
            }
            
            // Navigation
            HStack(spacing: 12) {
                if currentStep > 0 {
                    Button(action: { currentStep -= 1 }) {
                        HStack {
                            Image(systemName: "chevron.left")
                            Text("Back")
                        }
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.textPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(PSColors.surfaceSecondary)
                        .cornerRadius(12)
                    }
                }
                
                Button(action: {
                    if currentStep < prompts.count - 1 {
                        currentStep += 1
                    } else {
                        createProphecy()
                    }
                }) {
                    HStack {
                        if isCreating {
                            ProgressView()
                                .progressViewStyle(CircularProgressViewStyle(tint: PSColors.background))
                                .scaleEffect(0.8)
                        } else {
                            Text(currentStep < prompts.count - 1 ? "Next" : "Create My Prophecy")
                            if currentStep < prompts.count - 1 {
                                Image(systemName: "chevron.right")
                            }
                        }
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.primary)
                    .cornerRadius(12)
                }
                .disabled(isCreating || !canProceed)
            }
            .padding()
        }
    }
    
    private var canProceed: Bool {
        guard currentStep < prompts.count else { return true }
        let prompt = prompts[currentStep]
        if prompt.required == true {
            return !(promptValues[prompt.id]?.isEmpty ?? true)
        }
        return true
    }
    
    @ViewBuilder
    private func promptCard(for prompt: APIClient.SharePrompt) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(prompt.label)
                .font(PSTypography.headline)
                .foregroundColor(PSColors.textPrimary)
            
            promptContent(for: prompt)
            
            if let error = error {
                Text(error)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.error)
            }
        }
        .padding(20)
        .background(PSColors.surface)
        .cornerRadius(16)
    }
    
    @ViewBuilder
    private func promptContent(for prompt: APIClient.SharePrompt) -> some View {
        switch prompt.type {
        case "text", "email", "phone", "url":
            TextField(prompt.placeholder ?? "", text: binding(for: prompt.id))
                .textFieldStyle(.plain)
                .padding()
                .background(PSColors.surfaceSecondary)
                .cornerRadius(8)
                .keyboardType(keyboardType(for: prompt.type))
                .autocapitalization(.none)
            
        case "select":
            if let options = prompt.options {
                VStack(spacing: 8) {
                    ForEach(options, id: \.value) { option in
                        Button(action: {
                            promptValues[prompt.id] = option.value
                        }) {
                            HStack {
                                Text(option.label)
                                    .foregroundColor(PSColors.textPrimary)
                                Spacer()
                                if promptValues[prompt.id] == option.value {
                                    Image(systemName: "checkmark.circle.fill")
                                        .foregroundColor(PSColors.primary)
                                }
                            }
                            .padding()
                            .background(promptValues[prompt.id] == option.value ? PSColors.primary.opacity(0.1) : PSColors.surfaceSecondary)
                            .cornerRadius(8)
                        }
                    }
                }
            }
            
        case "ai_tone":
            if let toneOptions = prompt.toneOptions {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 100))], spacing: 12) {
                    ForEach(toneOptions, id: \.value) { option in
                        Button(action: {
                            promptValues[prompt.id] = option.value
                        }) {
                            VStack(spacing: 4) {
                                Text(option.emoji ?? "✨")
                                    .font(.title2)
                                Text(option.label)
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textPrimary)
                            }
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .background(promptValues[prompt.id] == option.value ? PSColors.primary.opacity(0.2) : PSColors.surfaceSecondary)
                            .cornerRadius(8)
                            .overlay(
                                RoundedRectangle(cornerRadius: 8)
                                    .stroke(promptValues[prompt.id] == option.value ? PSColors.primary : Color.clear, lineWidth: 2)
                            )
                        }
                    }
                }
            }
            
            if prompt.allowExamples == true {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Examples (optional)")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    TextEditor(text: binding(for: "\(prompt.id)_examples"))
                        .frame(height: 80)
                        .padding(8)
                        .background(PSColors.surfaceSecondary)
                        .cornerRadius(8)
                }
                .padding(.top, 12)
            }
            
        case "time":
            DatePicker(
                "",
                selection: Binding<Date>(
                    get: {
                        let formatter = DateFormatter()
                        formatter.dateFormat = "HH:mm"
                        return formatter.date(from: promptValues[prompt.id] ?? "09:00") ?? Date()
                    },
                    set: { newDate in
                        let formatter = DateFormatter()
                        formatter.dateFormat = "HH:mm"
                        promptValues[prompt.id] = formatter.string(from: newDate)
                    }
                ),
                displayedComponents: .hourAndMinute
            )
            .labelsHidden()
            .datePickerStyle(.wheel)
            
        default:
            TextField(prompt.placeholder ?? "", text: binding(for: prompt.id))
                .textFieldStyle(.plain)
                .padding()
                .background(PSColors.surfaceSecondary)
                .cornerRadius(8)
        }
    }
    
    private func binding(for promptId: String) -> Binding<String> {
        Binding(
            get: { promptValues[promptId] ?? "" },
            set: { promptValues[promptId] = $0 }
        )
    }
    
    private func keyboardType(for type: String) -> UIKeyboardType {
        switch type {
        case "email": return .emailAddress
        case "phone": return .phonePad
        case "url": return .URL
        default: return .default
        }
    }
    
    private var successView: some View {
        VStack(spacing: 24) {
            Spacer()
            
            Text("🎉")
                .font(.system(size: 80))
            
            Text("Prophecy Created!")
                .font(PSTypography.largeTitle)
                .foregroundColor(PSColors.textPrimary)
            
            Text(prophecyName)
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textSecondary)
            
            Spacer()
            
            Button(action: { onComplete() }) {
                Text("View My Prophecies")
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
    
    private func createProphecy() {
        guard let accessToken = keychain.accessToken else {
            error = "Not logged in"
            return
        }
        
        isCreating = true
        error = nil
        
        Task {
            do {
                // Create the prophecy using the API
                let response = try await api.createProphecy(
                    name: prophecyName,
                    description: prophecyDescription,
                    values: promptValues,
                    schedule: promptValues["schedule"] ?? promptValues["time"],
                    icon: icon,
                    workspaceId: AuthManager.shared.currentWorkspaceId,
                    prompts: prompts.map { prompt in
                        [
                            "id": prompt.id,
                            "type": prompt.type,
                            "label": prompt.label,
                            "placeholder": prompt.placeholder ?? "",
                            "required": prompt.required ?? false
                        ] as [String: Any]
                    },
                    accessToken: accessToken
                )
                
                await MainActor.run {
                    isCreating = false
                    withAnimation(.spring(response: 0.4)) {
                        showSuccess = true
                    }
                    
                    // Refresh prophecies
                    Task {
                        await ProphecyManager.shared.fetchProphecies()
                    }
                }
            } catch {
                await MainActor.run {
                    self.error = "Failed to create prophecy"
                    isCreating = false
                }
            }
        }
    }
}

