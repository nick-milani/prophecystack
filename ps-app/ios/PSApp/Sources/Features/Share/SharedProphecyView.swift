import SwiftUI

/// View shown when user opens a shared prophecy link
struct SharedProphecyView: View {
    let shareId: String
    @Environment(\.dismiss) private var dismiss
    @StateObject private var authManager = AuthManager.shared
    
    @State private var preview: APIClient.SharedProphecyPreview?
    @State private var isLoading = true
    @State private var error: String?
    @State private var showingSignIn = false
    @State private var isActivating = false
    @State private var activatedProphecy: APIClient.CreateFromTemplateResponse?
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if isLoading {
                    ProgressView()
                        .tint(PSColors.primary)
                } else if let error = error {
                    errorView(error)
                } else if let activated = activatedProphecy {
                    successView(activated)
                } else if let preview = preview {
                    previewView(preview)
                }
            }
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Close") {
                        dismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .sheet(isPresented: $showingSignIn) {
                WelcomeView()
            }
        }
        .task {
            await loadPreview()
        }
    }
    
    // MARK: - Preview View
    
    private func previewView(_ preview: APIClient.SharedProphecyPreview) -> some View {
        VStack(spacing: 24) {
            Spacer()
            
            // Icon
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.15))
                    .frame(width: 80, height: 80)
                
                Image(systemName: preview.sfSymbol)
                    .font(.system(size: 36))
                    .foregroundColor(PSColors.primary)
            }
            
            // Info
            VStack(spacing: 8) {
                Text(preview.name)
                    .font(PSTypography.title)
                    .foregroundColor(PSColors.textPrimary)
                    .multilineTextAlignment(.center)
                
                Text(preview.description)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32)
            }
            
            // Shared by
            HStack(spacing: 4) {
                Image(systemName: "person.fill")
                    .font(.system(size: 12))
                Text("Shared by \(preview.sharedBy)")
                    .font(PSTypography.caption)
            }
            .foregroundColor(PSColors.textTertiary)
            
            // Usage count
            if preview.usageCount > 0 {
                HStack(spacing: 4) {
                    Image(systemName: "person.2.fill")
                        .font(.system(size: 12))
                    Text("\(preview.usageCount) people using this")
                        .font(PSTypography.caption)
                }
                .foregroundColor(PSColors.textTertiary)
            }
            
            Spacer()
            
            // CTA
            VStack(spacing: 12) {
                Button(action: {
                    if authManager.isAuthenticated {
                        Task {
                            await activateProphecy()
                        }
                    } else {
                        showingSignIn = true
                    }
                }) {
                    HStack {
                        if isActivating {
                            ProgressView()
                                .tint(PSColors.background)
                        } else {
                            Image(systemName: "wand.and.stars")
                            Text("Get This Prophecy")
                        }
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.primary)
                    .cornerRadius(12)
                }
                .disabled(isActivating)
                
                if !authManager.isAuthenticated {
                    Text("Sign in to activate this prophecy")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                }
            }
            .padding(.horizontal)
            .padding(.bottom, 32)
        }
    }
    
    // MARK: - Success View
    
    private func successView(_ response: APIClient.CreateFromTemplateResponse) -> some View {
        VStack(spacing: 24) {
            Spacer()
            
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.15))
                    .frame(width: 100, height: 100)
                
                Image(systemName: "checkmark")
                    .font(.system(size: 50, weight: .bold))
                    .foregroundColor(PSColors.primary)
            }
            
            VStack(spacing: 8) {
                Text("Prophecy Activated!")
                    .font(PSTypography.title)
                    .foregroundColor(PSColors.textPrimary)
                
                Text(response.name)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
            }
            
            Spacer()
            
            Button(action: {
                dismiss()
                // Navigate to prophecy
                NotificationCenter.default.post(
                    name: .openProphecy,
                    object: nil,
                    userInfo: ["prophecyId": response.id]
                )
            }) {
                Text("View Prophecy")
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.primary)
                    .cornerRadius(12)
            }
            .padding(.horizontal)
            .padding(.bottom, 32)
        }
    }
    
    // MARK: - Error View
    
    private func errorView(_ message: String) -> some View {
        VStack(spacing: 16) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.system(size: 50))
                .foregroundColor(PSColors.error)
            
            Text(message)
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
                .multilineTextAlignment(.center)
            
            Button("Try Again") {
                Task {
                    await loadPreview()
                }
            }
            .font(PSTypography.button)
            .foregroundColor(PSColors.primary)
        }
        .padding()
    }
    
    // MARK: - API Calls
    
    private func loadPreview() async {
        isLoading = true
        error = nil
        
        do {
            preview = try await api.getSharedProphecy(shareId: shareId)
        } catch {
            self.error = "This share link is no longer valid"
        }
        
        isLoading = false
    }
    
    private func activateProphecy() async {
        guard let accessToken = keychain.accessToken else {
            showingSignIn = true
            return
        }
        
        isActivating = true
        
        do {
            let response = try await api.activateSharedProphecy(
                shareId: shareId,
                values: [:], // TODO: Collect values if needed
                accessToken: accessToken
            )
            
            // Refresh prophecies
            await ProphecyManager.shared.fetchProphecies()
            
            activatedProphecy = response
        } catch {
            self.error = "Failed to activate prophecy"
        }
        
        isActivating = false
    }
}

#Preview {
    SharedProphecyView(shareId: "abc123")
}

