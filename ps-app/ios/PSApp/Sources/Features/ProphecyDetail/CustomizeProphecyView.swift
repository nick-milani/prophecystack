import SwiftUI

struct CustomizeProphecyView: View {
    let prophecyId: String
    let prophecyName: String
    @Environment(\.dismiss) private var dismiss
    
    @State private var customRequest = ""
    @State private var isLoading = false
    @State private var isApplying = false
    @State private var options: APIClient.CustomizationOptions?
    @State private var previewResult: APIClient.CustomizePreviewResponse?
    @State private var applyResult: APIClient.CustomizeApplyResponse?
    @State private var error: String?
    @State private var showingSuccess = false
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if showingSuccess, let result = applyResult {
                    successView(result: result)
                } else {
                    ScrollView {
                        VStack(spacing: 24) {
                            // Header
                            headerSection
                            
                            // Suggestions (if no custom input yet)
                            if customRequest.isEmpty {
                                suggestionsSection
                            }
                            
                            // Custom input
                            customInputSection
                            
                            // Preview
                            if let preview = previewResult {
                                previewSection(preview: preview)
                            }
                            
                            // Error
                            if let error = error {
                                errorSection(error: error)
                            }
                            
                            Spacer(minLength: 100)
                        }
                        .padding()
                    }
                    
                    // Bottom action bar
                    VStack {
                        Spacer()
                        actionBar
                    }
                }
            }
            .navigationTitle("Customize")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancel") {
                        dismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
        .task {
            await loadOptions()
        }
    }
    
    // MARK: - Header
    
    private var headerSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 48, height: 48)
                    
                    Image(systemName: "wand.and.stars")
                        .font(.system(size: 22))
                        .foregroundColor(PSColors.primary)
                }
                
                VStack(alignment: .leading, spacing: 2) {
                    Text("Customize \(prophecyName)")
                        .font(PSTypography.title3)
                        .foregroundColor(PSColors.textPrimary)
                    
                    Text("Add features, change behavior, make it yours")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    
    // MARK: - Suggestions
    
    private var suggestionsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            if isLoading && options == nil {
                HStack {
                    ProgressView()
                        .tint(PSColors.primary)
                    Text("Loading suggestions...")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                }
                .frame(maxWidth: .infinity)
                .padding()
            } else if let suggestions = options?.suggestions, !suggestions.isEmpty {
                Text("Quick Customizations")
                    .font(PSTypography.captionBold)
                    .foregroundColor(PSColors.textSecondary)
                
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 12) {
                    ForEach(suggestions) { suggestion in
                        SuggestionCard(suggestion: suggestion) {
                            if suggestion.id == "custom" {
                                // Focus the text field
                            } else {
                                customRequest = suggestion.label
                                Task {
                                    await previewChanges()
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    
    // MARK: - Custom Input
    
    private var customInputSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Or describe what you want")
                .font(PSTypography.captionBold)
                .foregroundColor(PSColors.textSecondary)
            
            VStack(spacing: 0) {
                TextField("e.g., Add outfit images using AI", text: $customRequest, axis: .vertical)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textPrimary)
                    .lineLimit(3...6)
                    .padding()
                    .textFieldStyle(.plain)
                
                Divider()
                    .background(PSColors.cardBorder)
                
                HStack {
                    Spacer()
                    
                    if !customRequest.isEmpty && previewResult == nil {
                        Button(action: {
                            Task {
                                await previewChanges()
                            }
                        }) {
                            HStack(spacing: 6) {
                                if isLoading {
                                    ProgressView()
                                        .scaleEffect(0.7)
                                        .tint(PSColors.primary)
                                } else {
                                    Image(systemName: "eye")
                                }
                                Text("Preview")
                            }
                            .font(PSTypography.buttonSmall)
                            .foregroundColor(PSColors.primary)
                        }
                        .disabled(isLoading)
                        .padding(.horizontal)
                        .padding(.vertical, 10)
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
    
    // MARK: - Preview
    
    private func previewSection(preview: APIClient.CustomizePreviewResponse) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Image(systemName: "eye.fill")
                    .foregroundColor(PSColors.info)
                Text("Preview of Changes")
                    .font(PSTypography.bodyBold)
                    .foregroundColor(PSColors.textPrimary)
                
                Spacer()
                
                Button(action: {
                    previewResult = nil
                }) {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundColor(PSColors.textTertiary)
                }
            }
            
            Text(preview.summary)
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
            
            VStack(alignment: .leading, spacing: 8) {
                ForEach(preview.changes, id: \.stepName) { change in
                    HStack(spacing: 10) {
                        Image(systemName: iconForAction(change.action))
                            .foregroundColor(colorForAction(change.action))
                            .font(.system(size: 14))
                            .frame(width: 20)
                        
                        VStack(alignment: .leading, spacing: 2) {
                            Text(change.stepName)
                                .font(PSTypography.captionBold)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Text(change.description)
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                        }
                    }
                }
            }
            .padding()
            .background(PSColors.background)
            .cornerRadius(10)
            
            if let warnings = preview.warnings, !warnings.isEmpty {
                ForEach(warnings, id: \.self) { warning in
                    HStack(spacing: 8) {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .foregroundColor(.orange)
                            .font(.system(size: 14))
                        
                        Text(warning)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
            }
        }
        .padding()
        .background(PSColors.cardBackground)
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(PSColors.info.opacity(0.3), lineWidth: 1)
        )
    }
    
    // MARK: - Error
    
    private func errorSection(error: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: "exclamationmark.circle.fill")
                .foregroundColor(PSColors.error)
            
            Text(error)
                .font(PSTypography.caption)
                .foregroundColor(PSColors.textPrimary)
        }
        .padding()
        .background(PSColors.error.opacity(0.1))
        .cornerRadius(10)
    }
    
    // MARK: - Action Bar
    
    private var actionBar: some View {
        VStack(spacing: 0) {
            Divider()
            
            HStack(spacing: 12) {
                if previewResult != nil {
                    Button(action: {
                        previewResult = nil
                        customRequest = ""
                    }) {
                        Text("Start Over")
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.textSecondary)
                            .padding(.vertical, 14)
                            .padding(.horizontal, 20)
                    }
                    
                    Button(action: {
                        Task {
                            await applyChanges()
                        }
                    }) {
                        HStack {
                            if isApplying {
                                ProgressView()
                                    .tint(PSColors.background)
                            } else {
                                Image(systemName: "checkmark.circle.fill")
                                Text("Apply Changes")
                            }
                        }
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                    }
                    .disabled(isApplying)
                }
            }
            .padding()
            .background(PSColors.cardBackground)
        }
    }
    
    // MARK: - Success View
    
    private func successView(result: APIClient.CustomizeApplyResponse) -> some View {
        VStack(spacing: 24) {
            Spacer()
            
            VStack(spacing: 16) {
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 100, height: 100)
                    
                    Image(systemName: "checkmark.circle.fill")
                        .font(.system(size: 50))
                        .foregroundColor(PSColors.primary)
                }
                
                Text("Customization Applied!")
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.textPrimary)
                
                Text(result.summary)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
            }
            
            // Applied changes
            VStack(alignment: .leading, spacing: 8) {
                ForEach(result.appliedChanges, id: \.self) { change in
                    HStack(spacing: 8) {
                        Image(systemName: "checkmark")
                            .foregroundColor(PSColors.primary)
                            .font(.system(size: 12, weight: .bold))
                        
                        Text(change)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textPrimary)
                    }
                }
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            
            Spacer()
            
            VStack(spacing: 12) {
                if let nextAction = result.nextAction {
                    Button(action: {
                        // TODO: Handle test run
                        dismiss()
                    }) {
                        HStack {
                            Image(systemName: nextAction.icon)
                            Text(nextAction.label)
                        }
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                    }
                }
                
                Button(action: { dismiss() }) {
                    Text("Done")
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.textSecondary)
                }
            }
            .padding()
        }
        .padding()
    }
    
    // MARK: - Helpers
    
    private func iconForAction(_ action: String) -> String {
        switch action {
        case "add": return "plus.circle.fill"
        case "modify": return "pencil.circle.fill"
        case "remove": return "minus.circle.fill"
        default: return "circle.fill"
        }
    }
    
    private func colorForAction(_ action: String) -> Color {
        switch action {
        case "add": return .green
        case "modify": return .blue
        case "remove": return .orange
        default: return PSColors.textSecondary
        }
    }
    
    // MARK: - API Calls
    
    private func loadOptions() async {
        guard let accessToken = keychain.accessToken else { return }
        
        isLoading = true
        
        do {
            options = try await api.getCustomizationOptions(prophecyId: prophecyId, accessToken: accessToken)
        } catch {
            self.error = "Couldn't load customization options"
        }
        
        isLoading = false
    }
    
    private func previewChanges() async {
        guard let accessToken = keychain.accessToken else { return }
        guard !customRequest.isEmpty else { return }
        
        isLoading = true
        error = nil
        
        do {
            previewResult = try await api.previewCustomization(
                prophecyId: prophecyId,
                request: customRequest,
                accessToken: accessToken
            )
        } catch {
            self.error = "Couldn't preview changes. Please try again."
        }
        
        isLoading = false
    }
    
    private func applyChanges() async {
        guard let accessToken = keychain.accessToken else { return }
        guard !customRequest.isEmpty else { return }
        
        isApplying = true
        error = nil
        
        do {
            applyResult = try await api.applyCustomization(
                prophecyId: prophecyId,
                request: customRequest,
                accessToken: accessToken
            )
            
            withAnimation {
                showingSuccess = true
            }
        } catch {
            self.error = "Couldn't apply changes. Please try again."
        }
        
        isApplying = false
    }
}

// MARK: - Suggestion Card

struct SuggestionCard: View {
    let suggestion: APIClient.CustomizeSuggestion
    let onTap: () -> Void
    
    var body: some View {
        Button(action: onTap) {
            VStack(alignment: .leading, spacing: 8) {
                Image(systemName: suggestion.icon)
                    .font(.system(size: 20))
                    .foregroundColor(PSColors.primary)
                
                Text(suggestion.label)
                    .font(PSTypography.captionBold)
                    .foregroundColor(PSColors.textPrimary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                
                Text(suggestion.description)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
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

#Preview {
    CustomizeProphecyView(prophecyId: "test-id", prophecyName: "What to Wear")
}
