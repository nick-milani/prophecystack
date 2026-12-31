import SwiftUI

struct LoginView: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var authManager = AuthManager.shared
    
    @State private var email = ""
    @State private var password = ""
    @State private var isLoading = false
    @State private var showError = false
    
    @FocusState private var focusedField: Field?
    
    enum Field {
        case email, password
    }
    
    var isFormValid: Bool {
        !email.isEmpty && email.contains("@") && password.count >= 6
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
                                
                                Image(systemName: "person.fill")
                                    .font(.system(size: 32))
                                    .foregroundColor(PSColors.primary)
                            }
                            
                            Text("Welcome Back")
                                .font(PSTypography.title)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Text("Sign in to continue")
                                .font(PSTypography.body)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        .padding(.top, 40)
                        
                        // Form
                        VStack(spacing: 16) {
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
                                    placeholder: "••••••••",
                                    text: $password
                                )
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
                        
                        // Login Button
                        Button(action: login) {
                            HStack {
                                if isLoading {
                                    ProgressView()
                                        .tint(PSColors.background)
                                } else {
                                    Text("Sign In")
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
                        Button(action: loginWithGoogle) {
                            HStack(spacing: 12) {
                                if authManager.isGoogleLoading {
                                    ProgressView()
                                        .tint(PSColors.textPrimary)
                                } else {
                                    Image(systemName: "globe")
                                        .font(.system(size: 18))
                                    Text("Continue with Google")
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
                        
                        // Forgot password
                        Button(action: { /* TODO: Forgot password */ }) {
                            Text("Forgot password?")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        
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
    
    private func login() {
        focusedField = nil
        isLoading = true
        showError = false
        
        Task {
            let success = await authManager.login(email: email, password: password)
            isLoading = false
            
            if success {
                dismiss()
            } else {
                // Show error message - authManager.error is already set with user-friendly message
                showError = true
            }
        }
    }
    
    private func loginWithGoogle() {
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
    LoginView()
}

