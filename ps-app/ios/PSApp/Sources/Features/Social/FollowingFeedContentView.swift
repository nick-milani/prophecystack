import SwiftUI

/// Non-sheet version of FollowingFeedView for use in tab navigation
struct FollowingFeedContentView: View {
    @EnvironmentObject var appState: AppState
    @State private var events: [APIClient.FeedEvent] = []
    @State private var isLoading = true
    @State private var nextCursor: String?
    @State private var hasMore = false
    @State private var followingCount = 0
    @State private var error: String?
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        ZStack {
            PSColors.background
                .ignoresSafeArea()
            
            if isLoading && events.isEmpty {
                ProgressView()
                    .tint(PSColors.primary)
            } else if events.isEmpty {
                emptyState
            } else {
                feedList
            }
        }
        .navigationTitle("Following")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(PSColors.background, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .task {
            await loadFeed()
        }
    }
    
    private var emptyState: some View {
        VStack(spacing: 20) {
            Image(systemName: "person.2.slash")
                .font(.system(size: 60))
                .foregroundColor(PSColors.textTertiary)
            
            Text("No Activity Yet")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            Text("When people you follow create or share prophecies, they'll appear here.")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 40)
            
            if followingCount == 0 {
                Text("Start following people to see their activity!")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.primary)
                    .padding(.top, 8)
            }
        }
    }
    
    private var feedList: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                ForEach(events) { event in
                    FeedEventRowView(event: event, onUserTap: { userId, displayName in
                        // Navigate to profile using current tab's path
                        switch appState.selectedTab {
                        case .home:
                            appState.homePath.append(.userProfile(userId: userId, displayName: displayName))
                        case .social:
                            appState.socialPath.append(.userProfile(userId: userId, displayName: displayName))
                        default:
                            appState.homePath.append(.userProfile(userId: userId, displayName: displayName))
                        }
                    })
                    
                    Divider()
                        .background(PSColors.cardBorder)
                        .padding(.leading, 70)
                }
                
                if hasMore {
                    HStack {
                        Spacer()
                        if isLoading {
                            ProgressView()
                                .tint(PSColors.primary)
                        } else {
                            Button("Load More") {
                                Task { await loadMore() }
                            }
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.primary)
                        }
                        Spacer()
                    }
                    .padding()
                }
            }
        }
        .refreshable {
            await loadFeed()
        }
    }
    
    private func loadFeed() async {
        guard let accessToken = keychain.accessToken else { return }
        
        isLoading = true
        error = nil
        
        do {
            let response = try await api.getFeed(accessToken: accessToken)
            events = response.events
            nextCursor = response.nextCursor
            hasMore = response.hasMore
            followingCount = response.followingCount
        } catch {
            self.error = error.localizedDescription
        }
        
        isLoading = false
    }
    
    private func loadMore() async {
        guard let accessToken = keychain.accessToken, let cursor = nextCursor else { return }
        
        isLoading = true
        
        do {
            let response = try await api.getFeed(cursor: cursor, accessToken: accessToken)
            events.append(contentsOf: response.events)
            nextCursor = response.nextCursor
            hasMore = response.hasMore
        } catch {
            self.error = error.localizedDescription
        }
        
        isLoading = false
    }
}

#Preview {
    NavigationStack {
        FollowingFeedContentView()
    }
    .environmentObject(AppState())
}
