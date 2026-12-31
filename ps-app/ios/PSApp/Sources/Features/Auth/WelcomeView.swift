import SwiftUI

struct WelcomeView: View {
    @State private var showOnboarding = false
    @State private var showLogin = false
    @State private var showRegister = false
    
    var body: some View {
        ZStack {
            // Background
            PSColors.background
                .ignoresSafeArea()
            
            // Gradient overlay
            LinearGradient(
                colors: [
                    PSColors.primary.opacity(0.15),
                    PSColors.background,
                    PSColors.background
                ],
                startPoint: .top,
                endPoint: .bottom
            )
            .ignoresSafeArea()
            
            VStack(spacing: 0) {
                Spacer()
                
                // Logo and Title
                VStack(spacing: 20) {
                    // AI Head Mascot - The Prophet
                    Image("MascotHead")
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                        .frame(width: 160, height: 160)
                    
                    VStack(spacing: 12) {
                        // >PS Logo - monospace style like desktop
                        Text("> PS")
                            .font(.system(size: 32, weight: .bold, design: .monospaced))
                            .foregroundColor(PSColors.primary)
                            .tracking(2)
                        
                        Text("Automate your life with AI")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
                
                Spacer()
                
                // Feature highlights
                VStack(spacing: 16) {
                    FeatureRow(
                        icon: "sparkles",
                        title: "AI-Powered Automation",
                        description: "Describe what you want, we'll make it happen"
                    )
                    
                    FeatureRow(
                        icon: "clock.fill",
                        title: "Set It & Forget It",
                        description: "Your prophecies run automatically"
                    )
                    
                    FeatureRow(
                        icon: "bell.fill",
                        title: "Stay Informed",
                        description: "Get notified when things happen"
                    )
                }
                .padding(.horizontal, 32)
                
                Spacer()
                
                // Buttons
                VStack(spacing: 12) {
                    Button(action: { showRegister = true }) {
                        Text("Get Started")
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.onPrimary)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 16)
                            .background(PSColors.primary)
                            .cornerRadius(12)
                    }
                    
                    Button(action: { showLogin = true }) {
                        Text("I already have an account")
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
                }
                .padding(.horizontal, 24)
                .padding(.bottom, 32)
            }
        }
        .fullScreenCover(isPresented: $showRegister) {
            RegisterView()
        }
        .fullScreenCover(isPresented: $showLogin) {
            LoginView()
        }
    }
}

struct FeatureRow: View {
    let icon: String
    let title: String
    let description: String
    
    var body: some View {
        HStack(spacing: 16) {
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.1))
                    .frame(width: 44, height: 44)
                
                Image(systemName: icon)
                    .font(.system(size: 18))
                    .foregroundColor(PSColors.primary)
            }
            
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(PSTypography.bodyBold)
                    .foregroundColor(PSColors.textPrimary)
                
                Text(description)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
            
            Spacer()
        }
    }
}

#Preview {
    WelcomeView()
}

