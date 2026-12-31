import SwiftUI

enum FeedbackType: String, CaseIterable {
    case bug = "bug"
    case feature = "feature"
    case general = "general"
    
    var label: String {
        switch self {
        case .bug: return "Bug Report"
        case .feature: return "Feature Request"
        case .general: return "General Feedback"
        }
    }
    
    var emoji: String {
        switch self {
        case .bug: return "🐛"
        case .feature: return "✨"
        case .general: return "💬"
        }
    }
    
    var placeholder: String {
        switch self {
        case .bug: return "What went wrong? What did you expect to happen?"
        case .feature: return "What feature would you like to see? How would it help you?"
        case .general: return "Tell us what's on your mind..."
        }
    }
}

/// Context for pre-populating feedback when reporting an issue from a failed run
struct FeedbackContext {
    let prophecyId: String?
    let prophecyName: String?
    let runId: String?
    let errorMessage: String?
    let issueType: String?
    let diagnosis: String?
    
    init(
        prophecyId: String? = nil,
        prophecyName: String? = nil,
        runId: String? = nil,
        errorMessage: String? = nil,
        issueType: String? = nil,
        diagnosis: String? = nil
    ) {
        self.prophecyId = prophecyId
        self.prophecyName = prophecyName
        self.runId = runId
        self.errorMessage = errorMessage
        self.issueType = issueType
        self.diagnosis = diagnosis
    }
    
    /// Generate pre-filled title for bug report
    var suggestedTitle: String {
        if let name = prophecyName {
            return "Issue with \(name)"
        }
        return ""
    }
    
    /// Generate pre-filled description with context
    var suggestedDescription: String {
        var parts: [String] = []
        
        if let error = errorMessage, !error.isEmpty {
            parts.append("**Error:** \(error)")
        }
        
        if let issue = issueType, !issue.isEmpty {
            parts.append("**Issue type:** \(issue)")
        }
        
        parts.append("")
        parts.append("**Additional context:**")
        parts.append("[Please describe what you were trying to do and what happened]")
        
        parts.append("")
        parts.append("---")
        parts.append("*Debug info (auto-filled):*")
        
        if let pid = prophecyId {
            parts.append("Prophecy ID: \(pid)")
        }
        if let rid = runId {
            parts.append("Run ID: \(rid)")
        }
        
        return parts.joined(separator: "\n")
    }
}

struct FeedbackView: View {
    @Environment(\.dismiss) private var dismiss
    
    // Optional pre-populated context (for bug reports from failed runs)
    var context: FeedbackContext?
    
    // Optional initial type (set from settings buttons)
    var initialType: FeedbackType?
    
    @State private var feedbackType: FeedbackType = .general
    @State private var title = ""
    @State private var description = ""
    @State private var isSubmitting = false
    @State private var isSubmitted = false
    @State private var errorMessage: String?
    
    @FocusState private var focusedField: Field?
    
    enum Field {
        case title
        case description
    }
    
    init(context: FeedbackContext? = nil, initialType: FeedbackType? = nil) {
        self.context = context
        self.initialType = initialType
        
        // Pre-populate if context provided (takes priority)
        if let ctx = context {
            _feedbackType = State(initialValue: .bug)
            _title = State(initialValue: ctx.suggestedTitle)
            _description = State(initialValue: ctx.suggestedDescription)
        } else if let type = initialType {
            // Use the initial type passed in
            _feedbackType = State(initialValue: type)
        }
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if isSubmitted {
                    successView
                } else {
                    formView
                }
            }
            .navigationTitle("Send Feedback")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Cancel") { dismiss() }
                        .foregroundColor(PSColors.textSecondary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
    }
    
    // MARK: - Success View
    
    private var successView: some View {
        VStack(spacing: 20) {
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
                Text("Thank you!")
                    .font(PSTypography.title)
                    .foregroundColor(PSColors.textPrimary)
                
                Text("Your feedback has been submitted.")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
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
            .padding(.horizontal)
            .padding(.bottom)
        }
    }
    
    // MARK: - Form View
    
    private var formView: some View {
        ScrollView {
            VStack(spacing: 24) {
                // Show type header when pre-selected, show selector when not
                if initialType != nil {
                    // Pre-selected type - just show which type it is
                    HStack(spacing: 8) {
                        Text(feedbackType.emoji)
                            .font(.system(size: 24))
                        Text(feedbackType.label)
                            .font(PSTypography.title3)
                            .foregroundColor(PSColors.textPrimary)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                } else {
                    // No pre-selection - show type selector
                    VStack(alignment: .leading, spacing: 12) {
                        Text("What type of feedback?")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                        
                        HStack(spacing: 8) {
                            ForEach(FeedbackType.allCases, id: \.self) { type in
                                feedbackTypeButton(type)
                            }
                        }
                    }
                }
                
                // Title Input
                VStack(alignment: .leading, spacing: 8) {
                    Text("Brief summary")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    PSTextField(
                        placeholder: "What's this about?",
                        text: $title
                    )
                }
                
                // Description Input
                VStack(alignment: .leading, spacing: 8) {
                    Text("Tell us more")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    ZStack(alignment: .topLeading) {
                        if description.isEmpty {
                            Text(feedbackType.placeholder)
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textTertiary)
                                .padding(.horizontal, 16)
                                .padding(.vertical, 16)
                        }
                        
                        TextEditor(text: $description)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textPrimary)
                            .scrollContentBackground(.hidden)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .frame(minHeight: 150)
                            .focused($focusedField, equals: .description)
                    }
                    .background(PSColors.cardBackground)
                    .cornerRadius(12)
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(focusedField == .description ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
                    )
                }
                
                // Error Message
                if let error = errorMessage {
                    HStack {
                        Image(systemName: "exclamationmark.circle.fill")
                            .foregroundColor(PSColors.error)
                        Text(error)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.error)
                    }
                }
                
                // Submit Button
                Button(action: submitFeedback) {
                    HStack {
                        if isSubmitting {
                            ProgressView()
                                .tint(PSColors.onPrimary)
                        } else {
                            Text("Send Feedback")
                        }
                    }
                    .font(PSTypography.button)
                    .foregroundColor(canSubmit ? PSColors.onPrimary : PSColors.textTertiary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(canSubmit ? PSColors.primary : PSColors.cardBorder)
                    .cornerRadius(12)
                }
                .disabled(!canSubmit || isSubmitting)
                
                // Footer
                Text("Your feedback helps us improve ProphecyStack 🙏")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
                    .multilineTextAlignment(.center)
            }
            .padding()
        }
    }
    
    // MARK: - Feedback Type Button
    
    private func feedbackTypeButton(_ type: FeedbackType) -> some View {
        Button(action: { feedbackType = type }) {
            VStack(spacing: 4) {
                Text(type.emoji)
                    .font(.system(size: 20))
                Text(type.label)
                    .font(PSTypography.caption)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .background(feedbackType == type ? PSColors.primary.opacity(0.15) : PSColors.cardBackground)
            .foregroundColor(feedbackType == type ? PSColors.primary : PSColors.textSecondary)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(feedbackType == type ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }
    
    // MARK: - Helpers
    
    private var canSubmit: Bool {
        !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
        !description.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
    
    private func submitFeedback() {
        guard canSubmit else { return }
        
        errorMessage = nil
        isSubmitting = true
        
        Task {
            do {
                guard let accessToken = KeychainHelper.shared.accessToken else {
                    errorMessage = "Please log in to submit feedback"
                    isSubmitting = false
                    return
                }
                
                let _ = try await APIClient.shared.submitFeedback(
                    title: title.trimmingCharacters(in: .whitespacesAndNewlines),
                    description: description.trimmingCharacters(in: .whitespacesAndNewlines),
                    type: feedbackType.rawValue,
                    accessToken: accessToken
                )
                
                isSubmitted = true
                
                // Auto-dismiss after showing success
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                    dismiss()
                }
            } catch {
                errorMessage = "Failed to submit feedback. Please try again."
            }
            
            isSubmitting = false
        }
    }
}

#Preview {
    FeedbackView()
}

