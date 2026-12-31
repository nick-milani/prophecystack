import SwiftUI

struct UserProfileView: View {
    let userId: String
    let displayName: String?
    
    @EnvironmentObject var appState: AppState
    @State private var user: APIClient.UserProfile?
    @State private var prophecies: [APIClient.PublicProphecy] = []
    @State private var isLoading = true
    @State private var isFollowing = false
    @State private var isUpdatingFollow = false
    @State private var error: String?
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        ScrollView {
            VStack(spacing: 24) {
                if isLoading {
                    loadingState
                } else if let user = user {
                    profileHeader(user: user)
                    statsSection(user: user)
                    actionButtons
                    propheciesSection
                } else {
                    errorState
                }
            }
            .padding()
        }
        .background(PSColors.background)
        .navigationTitle(displayName ?? "Profile")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(PSColors.background, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            await loadProfile()
        }
    }
    
    private var loadingState: some View {
        VStack(spacing: 16) {
            ProgressView()
                .tint(PSColors.primary)
            Text("Loading profile...")
                .font(PSTypography.caption)
                .foregroundColor(PSColors.textSecondary)
        }
        .frame(maxWidth: .infinity, minHeight: 300)
    }
    
    private var errorState: some View {
        VStack(spacing: 16) {
            Image(systemName: "person.crop.circle.badge.exclamationmark")
                .font(.system(size: 48))
                .foregroundColor(PSColors.textTertiary)
            
            Text("Couldn't load profile")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
            
            Button("Try Again") {
                Task { await loadProfile() }
            }
            .font(PSTypography.button)
            .foregroundColor(PSColors.primary)
        }
        .frame(maxWidth: .infinity, minHeight: 300)
    }
    
    private func profileHeader(user: APIClient.UserProfile) -> some View {
        VStack(spacing: 16) {
            // Profile picture
            ProfilePictureView(
                url: user.profilePictureUrl,
                displayName: user.displayName,
                size: 100
            )
            
            // Name and username
            VStack(spacing: 4) {
                if let displayName = user.displayName {
                    Text(displayName)
                        .font(PSTypography.title2)
                        .foregroundColor(PSColors.textPrimary)
                }
                
                // Show username (preferred) or fallback to profileSlug
                if let username = user.username ?? user.profileSlug {
                    Text("@\(username)")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                }
            }
            
            // Bio
            if let bio = user.bio, !bio.isEmpty {
                Text(bio)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal)
            }
        }
    }
    
    private func statsSection(user: APIClient.UserProfile) -> some View {
        HStack(spacing: 40) {
            statItem(count: user.publicProphecyCount ?? 0, label: "Prophecies")
            statItem(count: user.followersCount ?? 0, label: "Followers")
            statItem(count: user.followingCount ?? 0, label: "Following")
        }
        .padding(.vertical, 8)
    }
    
    private func statItem(count: Int, label: String) -> some View {
        VStack(spacing: 4) {
            Text("\(count)")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            Text(label)
                .font(PSTypography.caption)
                .foregroundColor(PSColors.textSecondary)
        }
    }
    
    private var actionButtons: some View {
        HStack(spacing: 12) {
            // Follow/Unfollow button
            Button(action: { 
                Task { await toggleFollow() }
            }) {
                HStack(spacing: 6) {
                    if isUpdatingFollow {
                        ProgressView()
                            .tint(isFollowing ? PSColors.textPrimary : PSColors.onPrimary)
                            .scaleEffect(0.8)
                    }
                    
                    Text(isFollowing ? "Following" : "Follow")
                        .font(PSTypography.button)
                }
                .foregroundColor(isFollowing ? PSColors.textPrimary : PSColors.onPrimary)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(isFollowing ? PSColors.cardBackground : PSColors.primary)
                .cornerRadius(10)
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(isFollowing ? PSColors.cardBorder : Color.clear, lineWidth: 1)
                )
            }
            .disabled(isUpdatingFollow)
            
            // Message button
            Button(action: {
                Task { await startConversation() }
            }) {
                Image(systemName: "paperplane.fill")
                    .font(.system(size: 16))
                    .foregroundColor(PSColors.textPrimary)
                    .frame(width: 44, height: 44)
                    .background(PSColors.cardBackground)
                    .cornerRadius(10)
                    .overlay(
                        RoundedRectangle(cornerRadius: 10)
                            .stroke(PSColors.cardBorder, lineWidth: 1)
                    )
            }
        }
        .padding(.horizontal)
    }
    
    private var propheciesSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Prophecies")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            if prophecies.isEmpty {
                Text("No public prophecies yet")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .frame(maxWidth: .infinity, minHeight: 100)
            } else {
                LazyVStack(spacing: 12) {
                    ForEach(prophecies) { prophecy in
                        publicProphecyCard(prophecy)
                    }
                }
            }
        }
    }
    
    private func publicProphecyCard(_ prophecy: APIClient.PublicProphecy) -> some View {
        HStack(spacing: 12) {
            Text(prophecy.icon ?? "🔮")
                .font(.system(size: 32))
            
            VStack(alignment: .leading, spacing: 4) {
                Text(prophecy.name)
                    .font(PSTypography.bodyBold)
                    .foregroundColor(PSColors.textPrimary)
                    .lineLimit(1)
                
                if let description = prophecy.description {
                    Text(description)
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                        .lineLimit(2)
                }
            }
            
            Spacer()
        }
        .padding()
        .background(PSColors.cardBackground)
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
    }
    
    // MARK: - Actions
    
    private func loadProfile() async {
        guard let accessToken = keychain.accessToken else { return }
        
        isLoading = true
        
        do {
            user = try await api.getUserProfile(userId: userId, accessToken: accessToken)
            prophecies = try await api.getUserProphecies(userId: userId, accessToken: accessToken)
            isFollowing = user?.isFollowing ?? false
        } catch {
            self.error = error.localizedDescription
        }
        
        isLoading = false
    }
    
    private func toggleFollow() async {
        guard let accessToken = keychain.accessToken else { return }
        
        isUpdatingFollow = true
        
        do {
            if isFollowing {
                _ = try await api.unfollowUser(userId: userId, accessToken: accessToken)
                isFollowing = false
                if var u = user {
                    u.followersCount = max(0, (u.followersCount ?? 1) - 1)
                    user = u
                }
            } else {
                _ = try await api.followUser(userId: userId, accessToken: accessToken)
                isFollowing = true
                if var u = user {
                    u.followersCount = (u.followersCount ?? 0) + 1
                    user = u
                }
            }
        } catch {
            self.error = error.localizedDescription
        }
        
        isUpdatingFollow = false
    }
    
    private func startConversation() async {
        guard let accessToken = keychain.accessToken else { return }
        
        do {
            let response = try await api.createConversation(participantIds: [userId], accessToken: accessToken)
            // Navigate to the conversation in the social tab
            appState.selectedTab = .social
            appState.socialPath = [.chat(response.conversation)]
        } catch {
            self.error = error.localizedDescription
        }
    }
}

#Preview {
    NavigationStack {
        UserProfileView(userId: "test-user", displayName: "John Doe")
    }
    .environmentObject(AppState())
}
