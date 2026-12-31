import SwiftUI

struct FollowingFeedView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var events: [APIClient.FeedEvent] = []
    @State private var isLoading = true
    @State private var nextCursor: String?
    @State private var hasMore = false
    @State private var followingCount = 0
    @State private var error: String?
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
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
        }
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
                    FeedEventRow(event: event)
                    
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

struct FeedEventRow: View {
    let event: APIClient.FeedEvent
    
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            // Profile picture
            ProfilePictureView(
                url: event.user.profilePictureUrl,
                displayName: event.user.displayName,
                size: 44
            )
            
            VStack(alignment: .leading, spacing: 4) {
                // User and action
                HStack(spacing: 4) {
                    Text(event.user.displayName ?? event.user.profileSlug ?? "Someone")
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                    
                    Text(actionText)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                }
                
                // Prophecy card (if applicable)
                if let prophecy = event.prophecy {
                    HStack(spacing: 10) {
                        Text(prophecy.icon ?? "🔮")
                            .font(.system(size: 24))
                        
                        VStack(alignment: .leading, spacing: 2) {
                            Text(prophecy.name ?? "Prophecy")
                                .font(PSTypography.bodyBold)
                                .foregroundColor(PSColors.textPrimary)
                                .lineLimit(1)
                        }
                        
                        Spacer()
                        
                        Image(systemName: "chevron.right")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundColor(PSColors.textTertiary)
                    }
                    .padding(12)
                    .background(PSColors.cardBackground)
                    .cornerRadius(12)
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(PSColors.cardBorder, lineWidth: 1)
                    )
                }
                
                // Timestamp
                Text(timeAgo)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
            }
            
            Spacer()
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }
    
    private var actionText: String {
        switch event.type {
        case "prophecy_created":
            return "created a prophecy"
        case "prophecy_updated":
            return "updated a prophecy"
        case "prophecy_deleted":
            return "removed a prophecy"
        case "prophecy_shared":
            return "shared a prophecy"
        case "prophecy_ran":
            return "ran a prophecy"
        default:
            return "did something"
        }
    }
    
    private var timeAgo: String {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: event.createdAt, relativeTo: Date())
    }
}

struct ProfilePictureView: View {
    let url: String?
    let displayName: String?
    let size: CGFloat
    
    var body: some View {
        if let urlString = url, let url = URL(string: urlString) {
            AsyncImage(url: url) { image in
                image
                    .resizable()
                    .aspectRatio(contentMode: .fill)
            } placeholder: {
                initialsView
            }
            .frame(width: size, height: size)
            .clipShape(Circle())
        } else {
            initialsView
        }
    }
    
    private var initialsView: some View {
        ZStack {
            Circle()
                .fill(PSColors.primary.opacity(0.15))
                .frame(width: size, height: size)
            
            Text(initials)
                .font(.system(size: size * 0.4, weight: .semibold))
                .foregroundColor(PSColors.primary)
        }
    }
    
    private var initials: String {
        guard let name = displayName, !name.isEmpty else { return "?" }
        let parts = name.components(separatedBy: " ")
        if parts.count >= 2 {
            return String(parts[0].prefix(1) + parts[1].prefix(1)).uppercased()
        }
        return String(name.prefix(2)).uppercased()
    }
}

#Preview {
    FollowingFeedView()
}
