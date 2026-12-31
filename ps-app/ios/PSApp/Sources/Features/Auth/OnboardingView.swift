import SwiftUI

struct OnboardingView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var currentPage = 0
    
    private let pages: [OnboardingPage] = [
        OnboardingPage(
            icon: "wand.and.stars",
            title: "Make a Wish",
            description: "Tell us what you want automated in plain English. Our AI will figure out how to make it happen.",
            example: "\"Send me the weather and outfit suggestion every morning\""
        ),
        OnboardingPage(
            icon: "bolt.fill",
            title: "We Handle the Rest",
            description: "Our AI connects to your apps, sets everything up, and runs it on schedule. No coding required.",
            example: nil
        ),
        OnboardingPage(
            icon: "bell.badge.fill",
            title: "Stay in the Loop",
            description: "Get notified when your prophecies run. See results right in the app or delivered to your email.",
            example: nil
        )
    ]
    
    var body: some View {
        ZStack {
            PSColors.background
                .ignoresSafeArea()
            
            VStack(spacing: 0) {
                // Skip button
                HStack {
                    Spacer()
                    Button("Skip") {
                        dismiss()
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.textSecondary)
                }
                .padding()
                
                // Page content
                TabView(selection: $currentPage) {
                    ForEach(0..<pages.count, id: \.self) { index in
                        OnboardingPageView(page: pages[index])
                            .tag(index)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .never))
                
                // Page indicator
                HStack(spacing: 8) {
                    ForEach(0..<pages.count, id: \.self) { index in
                        Circle()
                            .fill(index == currentPage ? PSColors.primary : PSColors.cardBorder)
                            .frame(width: 8, height: 8)
                            .animation(.easeInOut(duration: 0.2), value: currentPage)
                    }
                }
                .padding(.bottom, 24)
                
                // Next/Done button
                Button(action: {
                    if currentPage < pages.count - 1 {
                        withAnimation {
                            currentPage += 1
                        }
                    } else {
                        dismiss()
                    }
                }) {
                    Text(currentPage < pages.count - 1 ? "Next" : "Get Started")
                        .font(PSTypography.button)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 16)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                }
                .padding(.horizontal, 24)
                .padding(.bottom, 32)
            }
        }
    }
}

struct OnboardingPage {
    let icon: String
    let title: String
    let description: String
    let example: String?
}

struct OnboardingPageView: View {
    let page: OnboardingPage
    
    var body: some View {
        VStack(spacing: 32) {
            Spacer()
            
            // Icon
            ZStack {
                Circle()
                    .fill(PSColors.primary.opacity(0.15))
                    .frame(width: 140, height: 140)
                
                Circle()
                    .fill(PSColors.primary.opacity(0.1))
                    .frame(width: 120, height: 120)
                
                Image(systemName: page.icon)
                    .font(.system(size: 50))
                    .foregroundColor(PSColors.primary)
            }
            
            // Text
            VStack(spacing: 16) {
                Text(page.title)
                    .font(PSTypography.title)
                    .foregroundColor(PSColors.textPrimary)
                    .multilineTextAlignment(.center)
                
                Text(page.description)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32)
                
                if let example = page.example {
                    Text(example)
                        .font(PSTypography.callout)
                        .foregroundColor(PSColors.primary)
                        .italic()
                        .padding()
                        .background(PSColors.primary.opacity(0.1))
                        .cornerRadius(12)
                        .padding(.horizontal, 32)
                        .padding(.top, 8)
                }
            }
            
            Spacer()
            Spacer()
        }
    }
}

#Preview {
    OnboardingView()
}

