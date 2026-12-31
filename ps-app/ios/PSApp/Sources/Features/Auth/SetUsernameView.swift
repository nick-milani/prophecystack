import SwiftUI

/// View to set username for OAuth users who don't have one yet
struct SetUsernameView: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var authManager = AuthManager.shared
    
    @State private var username = ""
    @State private var isLoading = false
    @State private var usernameError = ""
    @State private var isCheckingUsername = false
    @State private var showSuccess = false
    
    // Username validation regex
    private let usernameRegex = /^[a-z][a-z0-9_]{2,29}$/
    
    var isUsernameValid: Bool {
        username.count >= 3 && 
        username.count <= 30 &&
        (try? usernameRegex.wholeMatch(in: username.lowercased())) != nil
    }
    
    var isFormValid: Bool {
        isUsernameValid && usernameError.isEmpty && !isCheckingUsername
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                ScrollView {
                    VStack(spacing: 32) {
                        // Header
                        VStack(spacing: 16) {
                            ZStack {
                                Circle()
                                    .fill(PSColors.primary.opacity(0.15))
                                    .frame(width: 80, height: 80)
                                
                                Image(systemName: "at")
                                    .font(.system(size: 36, weight: .bold))
                                    .foregroundColor(PSColors.primary)
                            }
                            
                            Text("Choose Your Username")
                                .font(PSTypography.title)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Text("This will be your unique identifier on PRPHT")
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textSecondary)
                                .multilineTextAlignment(.center)
                        }
                        .padding(.top, 40)
                        
                        // Username input
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Username")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                            
                            HStack(spacing: 8) {
                                Text("@")
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textSecondary)
                                
                                TextField("username", text: $username)
                                    .font(PSTypography.body)
                                    .textContentType(.username)
                                    .autocapitalization(.none)
                                    .autocorrectionDisabled()
                                    .foregroundColor(PSColors.textPrimary)
                                    .onChange(of: username) { _, newValue in
                                        // Normalize to lowercase
                                        let normalized = newValue.lowercased().replacingOccurrences(of: " ", with: "_")
                                        if normalized != newValue {
                                            username = normalized
                                        }
                                        usernameError = ""
                                    }
                                    .onSubmit {
                                        checkUsernameAvailability()
                                    }
                                
                                if isCheckingUsername {
                                    ProgressView()
                                        .scaleEffect(0.8)
                                } else if !username.isEmpty && isUsernameValid && usernameError.isEmpty {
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
                            } else if !username.isEmpty && !isUsernameValid {
                                Text("3-30 characters, lowercase letters, numbers, underscores. Must start with a letter.")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textTertiary)
                            }
                        }
                        .padding(.horizontal, 24)
                        
                        // Check availability button
                        if !username.isEmpty && isUsernameValid && usernameError.isEmpty && !isCheckingUsername {
                            Button("Check Availability") {
                                checkUsernameAvailability()
                            }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.primary)
                            .padding(.horizontal, 24)
                        }
                        
                        // Save button
                        Button(action: saveUsername) {
                            HStack {
                                if isLoading {
                                    ProgressView()
                                        .tint(PSColors.background)
                                } else {
                                    Text("Save Username")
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
                        .padding(.horizontal, 24)
                        
                        // Info text
                        Text("Your username cannot be changed later without contacting support.")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textTertiary)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 40)
                        
                        Spacer(minLength: 100)
                    }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .alert("Username Set!", isPresented: $showSuccess) {
                Button("Continue") {
                    dismiss()
                }
            } message: {
                Text("Your username @\(username) has been saved.")
            }
        }
    }
    
    private func checkUsernameAvailability() {
        guard isUsernameValid else { return }
        
        isCheckingUsername = true
        usernameError = ""
        
        Task {
            do {
                let result = try await APIClient.shared.checkUsernameAvailability(username: username.lowercased())
                await MainActor.run {
                    isCheckingUsername = false
                    if !result.available {
                        usernameError = result.error ?? "Username not available"
                    }
                }
            } catch {
                await MainActor.run {
                    isCheckingUsername = false
                    usernameError = "Failed to check username"
                }
            }
        }
    }
    
    private func saveUsername() {
        guard isFormValid else { return }
        guard let accessToken = KeychainHelper.shared.accessToken else {
            usernameError = "Not logged in"
            return
        }
        
        isLoading = true
        
        Task {
            do {
                let result = try await APIClient.shared.setUsername(username: username.lowercased(), accessToken: accessToken)
                await MainActor.run {
                    isLoading = false
                    if result.success {
                        // Update current user in AuthManager
                        authManager.refreshCurrentUser()
                        showSuccess = true
                    } else {
                        usernameError = result.error ?? "Failed to set username"
                    }
                }
            } catch {
                await MainActor.run {
                    isLoading = false
                    usernameError = "Failed to set username: \(error.localizedDescription)"
                }
            }
        }
    }
}

#Preview {
    SetUsernameView()
}
