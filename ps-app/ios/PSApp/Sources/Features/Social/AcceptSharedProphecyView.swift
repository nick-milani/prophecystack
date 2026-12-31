import SwiftUI

struct AcceptSharedProphecyView: View {
    let conversationId: String
    let messageId: String
    
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var appState: AppState
    @State private var info: APIClient.AcceptProphecyInfo?
    @State private var isLoading = true
    @State private var error: String?
    @State private var values: [String: String] = [:]
    @State private var isAccepting = false
    @State private var showingSuccess = false
    @State private var templateDetail: APIClient.TemplateDetail?
    @State private var showingWizard = false
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
            Group {
                if isLoading {
                    ProgressView()
                        .tint(PSColors.primary)
                } else if let info = info {
                    ScrollView {
                        VStack(spacing: 24) {
                            // Prophecy preview card
                            ProphecyPreviewCard(
                                name: info.name,
                                description: info.description,
                                icon: info.icon ?? "🔮",
                                sfSymbol: info.sfSymbol ?? "wand.and.stars"
                            )
                            
                            // Only show simple form for non-template prophecies
                            if info.templateId == nil && info.requiresConfiguration, let prompts = info.prompts, !prompts.isEmpty {
                                // Configuration form (only for non-template prophecies)
                                VStack(alignment: .leading, spacing: 16) {
                                    Text("Configure Prophecy")
                                        .font(PSTypography.headline)
                                        .foregroundColor(PSColors.textPrimary)
                                    
                                    Text("This prophecy needs some information before it can be added to your collection.")
                                        .font(PSTypography.body)
                                        .foregroundColor(PSColors.textSecondary)
                                    
                                    ForEach(prompts, id: \.id) { prompt in
                                        PromptInputField(
                                            prompt: prompt,
                                            value: Binding(
                                                get: { values[prompt.id] ?? prompt.defaultValue ?? "" },
                                                set: { values[prompt.id] = $0 }
                                            )
                                        )
                                    }
                                }
                                .padding()
                                .background(PSColors.cardBackground)
                                .cornerRadius(12)
                            }
                            
                            if let error = error {
                                Text(error)
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.error)
                                    .padding()
                                    .frame(maxWidth: .infinity)
                                    .background(PSColors.error.opacity(0.1))
                                    .cornerRadius(8)
                            }
                            
                            // Accept button or Setup Wizard button
                            if info.templateId != nil && info.requiresConfiguration && templateDetail != nil {
                                // Template prophecy - show wizard button
                                Button(action: { showingWizard = true }) {
                                    HStack {
                                        Image(systemName: "wand.and.stars")
                                        Text("Set Up Prophecy")
                                    }
                                    .font(PSTypography.button)
                                    .foregroundColor(PSColors.onPrimary)
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 14)
                                    .background(PSColors.primary)
                                    .cornerRadius(12)
                                }
                                .padding(.horizontal)
                                .sheet(isPresented: $showingWizard) {
                                    if let templateDetail = templateDetail, let templateId = info.templateId {
                                        let template = createProphecyTemplate(from: templateDetail, templateId: templateId)
                                        SmartPromptFlowView(
                                            template: template,
                                            acceptProphecyContext: SmartPromptFlowView.AcceptProphecyContext(
                                                conversationId: conversationId,
                                                messageId: messageId
                                            )
                                        )
                                        .environmentObject(appState)
                                    }
                                }
                            } else {
                                // Non-template or no configuration needed - simple accept
                                Button(action: acceptProphecy) {
                                    HStack {
                                        if isAccepting {
                                            ProgressView()
                                                .tint(PSColors.onPrimary)
                                        } else {
                                            Image(systemName: "checkmark.circle.fill")
                                            Text("Accept Prophecy")
                                        }
                                    }
                                    .font(PSTypography.button)
                                    .foregroundColor(PSColors.onPrimary)
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 14)
                                    .background(PSColors.primary)
                                    .cornerRadius(12)
                                }
                                .disabled(isAccepting || (info.requiresConfiguration && !isFormValid && info.prompts != nil))
                                .padding(.horizontal)
                            }
                        }
                        .padding()
                    }
                } else {
                    VStack(spacing: 16) {
                        Image(systemName: "exclamationmark.triangle")
                            .font(.system(size: 48))
                            .foregroundColor(PSColors.error)
                        
                        Text("Failed to load prophecy")
                            .font(PSTypography.headline)
                            .foregroundColor(PSColors.textPrimary)
                        
                        if let error = error {
                            Text(error)
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textSecondary)
                                .multilineTextAlignment(.center)
                        }
                        
                        Button("Close") {
                            dismiss()
                        }
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .padding(.horizontal, 24)
                        .padding(.vertical, 12)
                        .background(PSColors.primary)
                        .cornerRadius(8)
                    }
                    .padding()
                }
            }
            .background(PSColors.background)
            .navigationTitle("Accept Prophecy")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
            .alert("Prophecy Added!", isPresented: $showingSuccess) {
                Button("OK") {
                    dismiss()
                }
            } message: {
                Text("The prophecy has been added to your collection.")
            }
            .task {
                await loadInfo()
            }
        }
    }
    
    private var isFormValid: Bool {
        guard let prompts = info?.prompts, !prompts.isEmpty else { 
            // No prompts means no configuration needed
            return true 
        }
        
        for prompt in prompts {
            if prompt.required == true {
                let value = values[prompt.id] ?? prompt.defaultValue ?? ""
                if value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    return false
                }
            }
        }
        
        return true
    }
    
    private func loadInfo() async {
        guard let accessToken = keychain.accessToken else {
            await MainActor.run {
                error = "Not authenticated"
                isLoading = false
            }
            return
        }
        
        do {
            let info = try await api.getAcceptProphecyInfo(
                conversationId: conversationId,
                messageId: messageId,
                accessToken: accessToken
            )
            
            // Initialize values with defaults
            var initialValues: [String: String] = [:]
            if let prompts = info.prompts {
                for prompt in prompts {
                    if let defaultValue = prompt.defaultValue {
                        initialValues[prompt.id] = defaultValue
                    }
                }
            }
            
            await MainActor.run {
                self.info = info
                self.values = initialValues
                self.isLoading = false
                
                // If it's a template prophecy, fetch template detail to show wizard
                if let templateId = info.templateId, info.requiresConfiguration {
                    Task {
                        await loadTemplateDetail(templateId: templateId)
                    }
                }
            }
        } catch {
            let errorMessage: String
            if let apiError = error as? APIClient.APIError {
                switch apiError {
                case .httpError(let code, let message):
                    errorMessage = message ?? "HTTP error \(code)"
                case .serverError(let message):
                    errorMessage = "Server error: \(message)"
                default:
                    errorMessage = apiError.localizedDescription
                }
            } else {
                errorMessage = error.localizedDescription
            }
            
            await MainActor.run {
                self.error = errorMessage
                self.isLoading = false
            }
        }
    }
    
    private func acceptProphecy() {
        guard let info = info, let accessToken = keychain.accessToken else { return }
        
        isAccepting = true
        error = nil
        
        Task {
            do {
                let response = try await api.acceptProphecy(
                    conversationId: conversationId,
                    messageId: messageId,
                    values: values,
                    accessToken: accessToken
                )
                
                await MainActor.run {
                    isAccepting = false
                    showingSuccess = true
                }
            } catch {
                let errorMessage: String
                if let apiError = error as? APIClient.APIError {
                    switch apiError {
                    case .httpError(let code, let message):
                        errorMessage = message ?? "HTTP error \(code)"
                    case .serverError(let message):
                        errorMessage = "Server error: \(message)"
                    default:
                        errorMessage = apiError.localizedDescription
                    }
                } else {
                    errorMessage = error.localizedDescription
                }
                
                await MainActor.run {
                    isAccepting = false
                    self.error = errorMessage
                }
            }
        }
    }
    
    private func loadTemplateDetail(templateId: String) async {
        guard let accessToken = keychain.accessToken else { return }
        
        do {
            let detail = try await api.getTemplate(id: templateId, accessToken: accessToken)
            await MainActor.run {
                templateDetail = detail
            }
        } catch {
            // If template fetch fails, fall back to simple form
            print("[AcceptSharedProphecyView] Failed to load template detail: \(error)")
        }
    }
    
    private func createProphecyTemplate(from detail: APIClient.TemplateDetail, templateId: String) -> ProphecyTemplate {
        // Convert category string to TemplateCategory
        let category = TemplateCategory(rawValue: detail.category.lowercased()) ?? .daily
        
        // Convert API prompts to TemplatePrompt
        let prompts = detail.prompts.map { apiPrompt in
            TemplatePrompt(
                id: apiPrompt.id,
                type: TemplatePrompt.PromptType(rawValue: apiPrompt.type) ?? .text,
                label: apiPrompt.label,
                placeholder: apiPrompt.placeholder,
                required: apiPrompt.required == true,
                defaultValue: apiPrompt.defaultValue,
                options: apiPrompt.options?.map { TemplatePrompt.PromptOption(value: $0.value, label: $0.label) }
            )
        }
        
        return ProphecyTemplate(
            id: templateId,
            name: detail.name,
            description: detail.description,
            category: category,
            usedBy: 0,
            icon: info?.icon ?? "🔮",
            viralHook: nil,
            prompts: prompts,
            averageRating: nil,
            ratingCount: nil,
            isPinned: false
        )
    }
}

struct ProphecyPreviewCard: View {
    let name: String
    let description: String?
    let icon: String
    let sfSymbol: String
    
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                Text(icon)
                    .font(.system(size: 40))
                
                VStack(alignment: .leading, spacing: 4) {
                    Text(name)
                        .font(PSTypography.title3)
                        .foregroundColor(PSColors.textPrimary)
                    
                    if let description = description, !description.isEmpty {
                        Text(description)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .lineLimit(3)
                    }
                }
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(PSColors.cardBackground)
        .cornerRadius(16)
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(PSColors.primary.opacity(0.3), lineWidth: 1)
        )
    }
}

struct PromptInputField: View {
    let prompt: APIClient.ProphecyPrompt
    @Binding var value: String
    
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(prompt.label)
                    .font(PSTypography.bodyBold)
                    .foregroundColor(PSColors.textPrimary)
                
                if prompt.required == true {
                    Text("*")
                        .foregroundColor(PSColors.error)
                }
            }
            
            switch prompt.type {
            case "text", "textarea":
                TextEditor(text: $value)
                    .font(PSTypography.body)
                    .frame(minHeight: prompt.type == "textarea" ? 100 : 44)
                    .padding(8)
                    .background(PSColors.background)
                    .cornerRadius(8)
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(PSColors.cardBorder, lineWidth: 1)
                    )
                
            case "select":
                if let options = prompt.options {
                    Picker(prompt.label, selection: $value) {
                        ForEach(options, id: \.value) { option in
                            Text(option.label).tag(option.value)
                        }
                    }
                    .pickerStyle(.menu)
                    .padding(8)
                    .background(PSColors.background)
                    .cornerRadius(8)
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(PSColors.cardBorder, lineWidth: 1)
                    )
                }
                
            default:
                TextField(prompt.placeholder ?? prompt.label, text: $value)
                    .font(PSTypography.body)
                    .padding(12)
                    .background(PSColors.background)
                    .cornerRadius(8)
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(PSColors.cardBorder, lineWidth: 1)
                    )
            }
            
            if let placeholder = prompt.placeholder, value.isEmpty {
                Text(placeholder)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
            }
        }
    }
}

#Preview {
    AcceptSharedProphecyView(conversationId: "test", messageId: "test")
}
