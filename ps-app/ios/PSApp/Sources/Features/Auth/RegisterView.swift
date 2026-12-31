import SwiftUI

struct RegisterView: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var authManager = AuthManager.shared
    
    @State private var username = ""
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    @State private var confirmPassword = ""
    @State private var isLoading = false
    @State private var showError = false
    @State private var usernameError = ""
    @State private var isCheckingUsername = false
    
    @FocusState private var focusedField: Field?
    
    enum Field {
        case username, name, email, password, confirmPassword
    }
    
    // Username validation regex
    private let usernameRegex = /^[a-z][a-z0-9_]{2,29}$/
    
    var isUsernameValid: Bool {
        username.count >= 3 && 
        username.count <= 30 &&
        (try? usernameRegex.wholeMatch(in: username.lowercased())) != nil
    }
    
    var isFormValid: Bool {
        isUsernameValid &&
        !email.isEmpty && 
        email.contains("@") && 
        password.count >= 6 && 
        password == confirmPassword &&
        usernameError.isEmpty
    }
    
    var passwordsMatch: Bool {
        password.isEmpty || confirmPassword.isEmpty || password == confirmPassword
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
                                
                                Image(systemName: "wand.and.stars")
                                    .font(.system(size: 32))
                                    .foregroundColor(PSColors.primary)
                            }
                            
                            Text("Create Account")
                                .font(PSTypography.title)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Text("Start automating your life")
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        .padding(.top, 40)
                        
                        // Form
                        VStack(spacing: 16) {
                            // Username (required)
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
                                        .focused($focusedField, equals: .username)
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
                                    Text("3-30 chars, letters, numbers, underscores. Must start with letter.")
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textTertiary)
                                }
                            }
                            
                            // Display Name (optional)
                            VStack(alignment: .leading, spacing: 8) {
                                HStack {
                                    Text("Display Name")
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textSecondary)
                                    Text("(optional)")
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textTertiary)
                                }
                                
                                PSTextField(
                                    placeholder: "Your display name",
                                    text: $name,
                                    textContentType: .name,
                                    autocapitalization: .words
                                )
                            }
                            
                            // Email
                            VStack(alignment: .leading, spacing: 8) {
                                Text("Email")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textSecondary)
                                
                                PSEmailField(
                                    placeholder: "you@example.com",
                                    text: $email
                                )
                            }
                            
                            // Password
                            VStack(alignment: .leading, spacing: 8) {
                                Text("Password")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textSecondary)
                                
                                PSSecureField(
                                    placeholder: "At least 6 characters",
                                    text: $password,
                                    textContentType: .newPassword
                                )
                            }
                            
                            // Confirm Password
                            VStack(alignment: .leading, spacing: 8) {
                                Text("Confirm Password")
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textSecondary)
                                
                                PSSecureField(
                                    placeholder: "Confirm your password",
                                    text: $confirmPassword,
                                    textContentType: .newPassword
                                )
                                .overlay(
                                    RoundedRectangle(cornerRadius: 12)
                                        .stroke(passwordsMatch ? Color.clear : PSColors.error, lineWidth: 2)
                                )
                                
                                if !passwordsMatch {
                                    Text("Passwords don't match")
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.error)
                                }
                            }
                        }
                        .padding(.horizontal, 24)
                        
                        // Error message
                        if let error = authManager.error, showError {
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
                            .cornerRadius(8)
                            .padding(.horizontal, 24)
                        }
                        
                        // Register Button
                        Button(action: register) {
                            HStack {
                                if isLoading {
                                    ProgressView()
                                        .tint(PSColors.background)
                                } else {
                                    Text("Create Account")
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
                        
                        // Divider
                        HStack {
                            Rectangle()
                                .fill(PSColors.cardBorder)
                                .frame(height: 1)
                            Text("or")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textTertiary)
                                .padding(.horizontal, 12)
                            Rectangle()
                                .fill(PSColors.cardBorder)
                                .frame(height: 1)
                        }
                        .padding(.horizontal, 24)
                        
                        // Google Sign In
                        Button(action: signUpWithGoogle) {
                            HStack(spacing: 12) {
                                if authManager.isGoogleLoading {
                                    ProgressView()
                                        .tint(PSColors.textPrimary)
                                } else {
                                    Image(systemName: "globe")
                                        .font(.system(size: 18))
                                    Text("Sign up with Google")
                                }
                            }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.textPrimary)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 16)
                            .background(PSColors.cardBackground)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(PSColors.cardBorder, lineWidth: 1)
                            )
                        }
                        .disabled(isLoading || authManager.isGoogleLoading)
                        .padding(.horizontal, 24)
                        
                        // Terms
                        Text("By creating an account, you agree to our Terms of Service and Privacy Policy")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textTertiary)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 40)
                        
                        Spacer(minLength: 100)
                    }
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button(action: { dismiss() }) {
                        Image(systemName: "xmark")
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
        }
    }
    
    private func register() {
        focusedField = nil
        isLoading = true
        showError = false
        
        Task {
            let success = await authManager.register(
                email: email, 
                password: password, 
                username: username.lowercased(),
                name: name.isEmpty ? nil : name
            )
            isLoading = false
            
            if success {
                // Go straight to the app - no onboarding needed!
                dismiss()
            } else {
                showError = true
            }
        }
    }
    
    private func checkUsernameAvailability() {
        guard isUsernameValid else { return }
        
        isCheckingUsername = true
        usernameError = ""
        
        Task {
            do {
                let isAvailable = try await APIClient.shared.checkUsernameAvailability(username: username.lowercased())
                await MainActor.run {
                    isCheckingUsername = false
                    if !isAvailable.available {
                        usernameError = isAvailable.error ?? "Username not available"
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
    
    private func signUpWithGoogle() {
        focusedField = nil
        showError = false
        
        Task {
            let success = await authManager.loginWithGoogle()
            
            if success {
                dismiss()
            } else if authManager.error != nil {
                showError = true
            }
        }
    }
}

#Preview {
    RegisterView()
}

