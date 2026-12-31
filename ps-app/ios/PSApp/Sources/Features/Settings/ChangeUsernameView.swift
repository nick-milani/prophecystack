import SwiftUI

struct ChangeUsernameView: View {
    var onComplete: () -> Void
    
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var authManager = AuthManager.shared
    
    @State private var newUsername = ""
    @State private var isLoading = false
    @State private var isCheckingAvailability = false
    @State private var usernameError = ""
    @State private var showConfirmation = false
    @State private var showSuccess = false
    @State private var successMessage = ""
    
    // Username validation regex
    private let usernameRegex = /^[a-z][a-z0-9_]{2,29}$/
    
    private var currentUsername: String? {
        authManager.currentUser?.username
    }
    
    var isUsernameValid: Bool {
        newUsername.count >= 3 && 
        newUsername.count <= 30 &&
        (try? usernameRegex.wholeMatch(in: newUsername.lowercased())) != nil
    }
    
    var isFormValid: Bool {
        isUsernameValid && 
        usernameError.isEmpty && 
        !isCheckingAvailability &&
        newUsername.lowercased() != currentUsername?.lowercased()
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background.ignoresSafeArea()
                
                ScrollView {
                    VStack(spacing: 24) {
                        // Warning banner
                        HStack(spacing: 12) {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .font(.system(size: 20))
                                .foregroundColor(.orange)
                            
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Important")
                                    .font(PSTypography.bodyBold)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                Text("When you change your username, your old username becomes available immediately. Anyone can claim it, and links using your old username will stop working.")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textSecondary)
                            }
                        }
                        .padding()
                        .background(Color.orange.opacity(0.1))
                        .cornerRadius(12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(Color.orange.opacity(0.3), lineWidth: 1)
                        )
                        
                        // Current username
                        if let current = currentUsername {
                            VStack(alignment: .leading, spacing: 8) {
                                Text("Current Username")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textSecondary)
                                
                                Text("@\(current)")
                                    .font(PSTypography.title3)
                                    .foregroundColor(PSColors.primary)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        
                        // New username input
                        VStack(alignment: .leading, spacing: 8) {
                            Text("New Username")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                            
                            HStack(spacing: 8) {
                                Text("@")
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textSecondary)
                                
                                TextField("newusername", text: $newUsername)
                                    .font(PSTypography.body)
                                    .textContentType(.username)
                                    .autocapitalization(.none)
                                    .autocorrectionDisabled()
                                    .foregroundColor(PSColors.textPrimary)
                                    .onChange(of: newUsername) { _, newValue in
                                        let normalized = newValue.lowercased().replacingOccurrences(of: " ", with: "_")
                                        if normalized != newValue {
                                            newUsername = normalized
                                        }
                                        usernameError = ""
                                    }
                                    .onSubmit {
                                        checkAvailability()
                                    }
                                
                                if isCheckingAvailability {
                                    ProgressView()
                                        .scaleEffect(0.8)
                                } else if !newUsername.isEmpty && isUsernameValid && usernameError.isEmpty && newUsername.lowercased() != currentUsername?.lowercased() {
                                    Image(systemName: "checkmark.circle.fill")
                                        .foregroundColor(PSColors.primary)
                                }
                            }
                            .padding()
                            .background(PSColors.cardBackground)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(!usernameError.isEmpty ? PSColors.error : Color.clear, lineWidth: 2)
                            )
                            
                            if !usernameError.isEmpty {
                                Text(usernameError)
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.error)
                            } else if !newUsername.isEmpty && !isUsernameValid {
                                Text("3-30 characters, lowercase letters, numbers, underscores. Must start with a letter.")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textTertiary)
                            } else if newUsername.lowercased() == currentUsername?.lowercased() {
                                Text("This is already your username")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textTertiary)
                            }
                        }
                        
                        // Check availability button
                        if !newUsername.isEmpty && isUsernameValid && usernameError.isEmpty && !isCheckingAvailability && newUsername.lowercased() != currentUsername?.lowercased() {
                            Button("Check Availability") {
                                checkAvailability()
                            }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.primary)
                        }
                        
                        Spacer(minLength: 40)
                        
                        // Change username button
                        Button(action: { showConfirmation = true }) {
                            HStack {
                                if isLoading {
                                    ProgressView()
                                        .tint(PSColors.background)
                                } else {
                                    Text("Change Username")
                                }
                            }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.onPrimary)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 16)
                            .background(isFormValid ? PSColors.primary : PSColors.cardBorder)
                            .cornerRadius(12)
                        }
                        .disabled(!isFormValid || isLoading)
                    }
                    .padding(24)
                }
            }
            .navigationTitle("Change Username")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
            .confirmationDialog(
                "Confirm Username Change",
                isPresented: $showConfirmation,
                titleVisibility: .visible
            ) {
                Button("Change to @\(newUsername.lowercased())", role: .destructive) {
                    changeUsername()
                }
                Button("Cancel", role: .cancel) { }
            } message: {
                Text("Your current username @\(currentUsername ?? "") will become available for anyone to claim immediately. This cannot be undone.")
            }
            .alert("Username Changed!", isPresented: $showSuccess) {
                Button("OK") {
                    onComplete()
                    dismiss()
                }
            } message: {
                Text(successMessage)
            }
        }
    }
    
    private func checkAvailability() {
        guard isUsernameValid else { return }
        
        isCheckingAvailability = true
        usernameError = ""
        
        Task {
            do {
                let result = try await APIClient.shared.checkUsernameAvailability(username: newUsername.lowercased())
                await MainActor.run {
                    isCheckingAvailability = false
                    if !result.available {
                        usernameError = result.error ?? "Username not available"
                    }
                }
            } catch {
                await MainActor.run {
                    isCheckingAvailability = false
                    usernameError = "Failed to check availability"
                }
            }
        }
    }
    
    private func changeUsername() {
        guard isFormValid else { return }
        guard let token = KeychainHelper.shared.accessToken else {
            usernameError = "Not logged in"
            return
        }
        
        isLoading = true
        
        Task {
            do {
                let result = try await APIClient.shared.changeUsername(
                    newUsername: newUsername.lowercased(),
                    confirmChange: true,
                    accessToken: token
                )
                await MainActor.run {
                    isLoading = false
                    if result.success == true {
                        successMessage = result.message ?? "Username changed successfully"
                        showSuccess = true
                    } else {
                        usernameError = result.error ?? "Failed to change username"
                    }
                }
            } catch {
                await MainActor.run {
                    isLoading = false
                    usernameError = "Failed to change username: \(error.localizedDescription)"
                }
            }
        }
    }
}

#Preview {
    ChangeUsernameView(onComplete: {})
}
