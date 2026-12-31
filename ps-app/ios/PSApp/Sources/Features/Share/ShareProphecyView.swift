import SwiftUI

/// View for sharing a prophecy
struct ShareProphecyView: View {
    let prophecy: Prophecy
    @Environment(\.dismiss) private var dismiss
    
    @State private var isGeneratingLink = false
    @State private var shareUrl: String?
    @State private var error: String?
    @State private var showingShareSheet = false
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                VStack(spacing: 24) {
                    // Prophecy Preview Card
                    prophecyCard
                    
                    // Share Button
                    if let shareUrl = shareUrl {
                        shareButton(url: shareUrl)
                    } else {
                        generateButton
                    }
                    
                    if let error = error {
                        Text(error)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.error)
                    }
                    
                    Spacer()
                    
                    // Viral info
                    viralInfo
                }
                .padding()
            }
            .navigationTitle("Share Prophecy")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button("Done") {
                        dismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .sheet(isPresented: $showingShareSheet) {
                if let shareUrl = shareUrl, let url = URL(string: shareUrl) {
                    SimpleShareSheet(items: [
                        "Check out my prophecy on ProphecyStack! 🔮\n\n\(prophecy.name)\n\n\(shareUrl)",
                        url
                    ])
                }
            }
        }
    }
    
    // MARK: - Prophecy Card
    
    private var prophecyCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 50, height: 50)
                    
                    Text(prophecy.icon)
                        .font(.system(size: 22))
                }
                
                VStack(alignment: .leading, spacing: 4) {
                    Text(prophecy.name)
                        .font(PSTypography.title3)
                        .foregroundColor(PSColors.textPrimary)
                    
                    Text(prophecy.description)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                        .lineLimit(2)
                }
                
                Spacer()
            }
            
            Divider()
                .background(PSColors.cardBorder)
            
            HStack {
                Image(systemName: "person.2.fill")
                    .foregroundColor(PSColors.textTertiary)
                Text("Share with friends so they can use it too!")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
        }
        .padding()
        .background(PSColors.cardBackground)
        .cornerRadius(16)
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
    }
    
    // MARK: - Generate Button
    
    private var generateButton: some View {
        Button(action: {
            Task {
                await generateShareLink()
            }
        }) {
            HStack {
                if isGeneratingLink {
                    ProgressView()
                        .tint(PSColors.background)
                } else {
                    Image(systemName: "link")
                    Text("Generate Share Link")
                }
            }
            .font(PSTypography.button)
            .foregroundColor(PSColors.onPrimary)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 16)
            .background(PSColors.primary)
            .cornerRadius(12)
        }
        .disabled(isGeneratingLink)
    }
    
    // MARK: - Share Button
    
    private func shareButton(url: String) -> some View {
        VStack(spacing: 12) {
            // Copy link
            Button(action: {
                UIPasteboard.general.string = url
                // TODO: Show toast
            }) {
                HStack {
                    Image(systemName: "doc.on.doc")
                    Text("Copy Link")
                    Spacer()
                    Text(url.replacingOccurrences(of: "https://", with: ""))
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                        .lineLimit(1)
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.textPrimary)
                .padding()
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                .overlay(
                    RoundedRectangle(cornerRadius: 12)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
            }
            
            // Share sheet
            Button(action: {
                showingShareSheet = true
            }) {
                HStack {
                    Image(systemName: "square.and.arrow.up")
                    Text("Share")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.onPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 16)
                .background(PSColors.primary)
                .cornerRadius(12)
            }
        }
    }
    
    // MARK: - Viral Info
    
    private var viralInfo: some View {
        VStack(spacing: 12) {
            HStack(spacing: 16) {
                viralStat(icon: "link", title: "Easy", subtitle: "One-tap activation")
                viralStat(icon: "person.badge.plus", title: "Viral", subtitle: "Friends can share too")
            }
        }
        .padding()
        .background(PSColors.cardBackground.opacity(0.5))
        .cornerRadius(12)
    }
    
    private func viralStat(icon: String, title: String, subtitle: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: icon)
                .font(.system(size: 16))
                .foregroundColor(PSColors.primary)
            
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(PSTypography.captionBold)
                    .foregroundColor(PSColors.textPrimary)
                Text(subtitle)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
            }
            
            Spacer()
        }
    }
    
    // MARK: - Generate Link
    
    private func generateShareLink() async {
        guard let accessToken = keychain.accessToken else {
            error = "Not authenticated"
            return
        }
        
        isGeneratingLink = true
        error = nil
        
        do {
            let response = try await api.createShare(prophecyId: prophecy.id, accessToken: accessToken)
            shareUrl = response.shareUrl
        } catch {
            self.error = "Failed to generate link"
        }
        
        isGeneratingLink = false
    }
}

// MARK: - Simple Share Sheet

struct SimpleShareSheet: UIViewControllerRepresentable {
    let items: [Any]
    
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }
    
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

#Preview {
    ShareProphecyView(prophecy: MockData.prophecies[0])
}

