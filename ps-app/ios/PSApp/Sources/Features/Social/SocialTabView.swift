import SwiftUI

struct SocialTabView: View {
    @EnvironmentObject var appState: AppState
    @State private var selectedSegment: SocialSegment = .messages
    @State private var conversations: [APIClient.DMConversation] = []
    @State private var events: [APIClient.FeedEvent] = []
    @State private var isLoading = true
    @State private var error: String?
    @State private var showingNewConversation = false
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    enum SocialSegment: String, CaseIterable {
        case messages = "Messages"
        case following = "Following"
        case profiles = "Profiles"
    }
    
    var body: some View {
        VStack(spacing: 0) {
            // Segmented control
            segmentedControl
                .padding(.horizontal)
                .padding(.vertical, 12)
            
            // Content
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if isLoading && selectedSegment == .messages && conversations.isEmpty {
                    ProgressView()
                        .tint(PSColors.primary)
                } else {
                    switch selectedSegment {
                    case .messages:
                        messagesContent
                    case .following:
                        followingContent
                    case .profiles:
                        ProfilesSearchView()
                    }
                }
            }
        }
        .background(PSColors.background)
        .navigationTitle("Social")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                if selectedSegment == .messages {
                    Button(action: { showingNewConversation = true }) {
                        Image(systemName: "square.and.pencil")
                            .foregroundColor(PSColors.primary)
                    }
                }
            }
        }
        .toolbarBackground(PSColors.background, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .sheet(isPresented: $showingNewConversation) {
            NewConversationSheet { participantIds in
                await startConversation(with: participantIds)
            }
        }
        .task {
            await loadData()
        }
        .onChange(of: selectedSegment) { _, _ in
            Task {
                await loadData()
            }
        }
    }
    
    private var segmentedControl: some View {
        HStack(spacing: 0) {
            ForEach(SocialSegment.allCases, id: \.self) { segment in
                Button(action: {
                    withAnimation(.easeInOut(duration: 0.2)) {
                        selectedSegment = segment
                    }
                }) {
                    Text(segment.rawValue)
                        .font(PSTypography.button)
                        .foregroundColor(selectedSegment == segment ? PSColors.textPrimary : PSColors.textSecondary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(
                            selectedSegment == segment ? PSColors.cardBackground : Color.clear
                        )
                        .cornerRadius(8)
                }
            }
        }
        .padding(4)
        .background(PSColors.background)
        .cornerRadius(10)
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
    }
    
    // MARK: - Messages Content
    
    private var messagesContent: some View {
        Group {
            if conversations.isEmpty {
                messagesEmptyState
            } else {
                messagesList
            }
        }
    }
    
    private var messagesEmptyState: some View {
        VStack(spacing: 20) {
            Image(systemName: "bubble.left.and.bubble.right")
                .font(.system(size: 60))
                .foregroundColor(PSColors.textTertiary)
            
            Text("No Messages Yet")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
            
            Text("Start a conversation to share prophecies and chat with friends.")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 40)
            
            Button(action: { showingNewConversation = true }) {
                HStack {
                    Image(systemName: "plus")
                    Text("Start a Conversation")
                }
                .font(PSTypography.button)
                .foregroundColor(PSColors.onPrimary)
                .padding(.horizontal, 24)
                .padding(.vertical, 14)
                .background(PSColors.primary)
                .cornerRadius(12)
            }
            .padding(.top, 8)
        }
    }
    
    private var messagesList: some View {
        List {
            ForEach(conversations) { conversation in
                Button(action: {
                    appState.socialPath.append(.chat(conversation))
                }) {
                    ConversationRowView(conversation: conversation)
                }
                .listRowBackground(PSColors.background)
                .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
            }
        }
        .listStyle(.plain)
        .refreshable {
            await loadConversations()
        }
    }
    
    // MARK: - Following Content
    
    private var followingContent: some View {
        Group {
            if events.isEmpty {
                followingEmptyState
            } else {
                followingList
            }
        }
    }
    
    private var followingEmptyState: some View {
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
        }
    }
    
    private var followingList: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                ForEach(events) { event in
                    FeedEventRowView(event: event, onUserTap: { userId, displayName in
                        appState.socialPath.append(.userProfile(userId: userId, displayName: displayName))
                    })
                    
                    Divider()
                        .background(PSColors.cardBorder)
                        .padding(.leading, 70)
                }
            }
        }
        .refreshable {
            await loadFeed()
        }
    }
    
    // MARK: - Data Loading
    
    private func loadData() async {
        switch selectedSegment {
        case .messages:
            await loadConversations()
        case .following:
            await loadFeed()
        case .profiles:
            // ProfilesSearchView loads its own data
            break
        }
    }
    
    private func loadConversations() async {
        guard let accessToken = keychain.accessToken else { return }
        
        isLoading = true
        error = nil
        
        do {
            conversations = try await api.getConversations(accessToken: accessToken)
        } catch {
            self.error = error.localizedDescription
        }
        
        isLoading = false
    }
    
    private func loadFeed() async {
        guard let accessToken = keychain.accessToken else { return }
        
        isLoading = true
        error = nil
        
        do {
            let response = try await api.getFeed(accessToken: accessToken)
            events = response.events
        } catch {
            self.error = error.localizedDescription
        }
        
        isLoading = false
    }
    
    private func startConversation(with participantIds: [String]) async {
        guard let accessToken = keychain.accessToken else { return }
        
        do {
            let response = try await api.createConversation(participantIds: participantIds, accessToken: accessToken)
            await loadConversations()
            // Navigate to the new conversation
            appState.socialPath.append(.chat(response.conversation))
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// MARK: - Conversation Row View

struct ConversationRowView: View {
    let conversation: APIClient.DMConversation
    
    var body: some View {
        HStack(spacing: 12) {
            // Avatar(s)
            if conversation.isGroup {
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 50, height: 50)
                    
                    Image(systemName: "person.3.fill")
                        .font(.system(size: 20))
                        .foregroundColor(PSColors.primary)
                }
            } else if let participant = conversation.participants.first {
                ProfilePictureView(
                    url: participant.profilePictureUrl,
                    displayName: participant.displayName,
                    size: 50
                )
            }
            
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(conversationTitle)
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                        .lineLimit(1)
                    
                    Spacer()
                    
                    if let lastMessage = conversation.lastMessage {
                        Text(timeAgo(from: lastMessage.createdAt))
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textTertiary)
                    }
                }
                
                HStack {
                    lastMessagePreview
                    
                    Spacer()
                    
                    if let unread = conversation.unreadCount, unread > 0 {
                        ZStack {
                            Circle()
                                .fill(PSColors.primary)
                                .frame(width: 20, height: 20)
                            
                            Text("\(unread)")
                                .font(.system(size: 11, weight: .bold))
                                .foregroundColor(PSColors.onPrimary)
                        }
                    }
                }
            }
        }
        .padding(.vertical, 4)
    }
    
    private var conversationTitle: String {
        if let title = conversation.title {
            return title
        }
        
        let names = conversation.participants.compactMap { $0.displayName ?? $0.profileSlug }
        if names.isEmpty {
            return "Chat"
        }
        return names.joined(separator: ", ")
    }
    
    @ViewBuilder
    private var lastMessagePreview: some View {
        if let lastMessage = conversation.lastMessage {
            if lastMessage.isDeleted {
                Text("Message deleted")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textTertiary)
                    .italic()
            } else if lastMessage.type == "prophecy_share" {
                HStack(spacing: 4) {
                    Image(systemName: "sparkles")
                        .font(.system(size: 12))
                    Text("Shared a prophecy")
                }
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
            } else {
                Text(lastMessage.isFromMe ? "You: ..." : "...")
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .lineLimit(1)
            }
        } else {
            Text("Start chatting")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textTertiary)
        }
    }
    
    private func timeAgo(from date: Date) -> String {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: date, relativeTo: Date())
    }
}

// MARK: - Feed Event Row View

struct FeedEventRowView: View {
    let event: APIClient.FeedEvent
    let onUserTap: (String, String?) -> Void
    
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            // Profile picture - tappable
            Button(action: {
                onUserTap(event.user.id, event.user.displayName ?? event.user.profileSlug)
            }) {
                ProfilePictureView(
                    url: event.user.profilePictureUrl,
                    displayName: event.user.displayName,
                    size: 44
                )
            }
            
            VStack(alignment: .leading, spacing: 4) {
                // User and action
                HStack(spacing: 4) {
                    Button(action: {
                        onUserTap(event.user.id, event.user.displayName ?? event.user.profileSlug)
                    }) {
                        Text(event.user.displayName ?? event.user.profileSlug ?? "Someone")
                            .font(PSTypography.bodyBold)
                            .foregroundColor(PSColors.textPrimary)
                    }
                    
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

// MARK: - New Conversation Sheet

struct NewConversationSheet: View {
    @Environment(\.dismiss) private var dismiss
    let onSelect: ([String]) async -> Void
    
    @State private var searchText = ""
    @State private var searchResults: [APIClient.UserSearchResult] = []
    @State private var isSearching = false
    @State private var searchTask: Task<Void, Never>?
    @State private var hasSearched = false
    @State private var searchError: String?
    @FocusState private var isSearchFieldFocused: Bool
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                // Search field
                HStack(spacing: 12) {
                    Image(systemName: "magnifyingglass")
                        .foregroundColor(PSColors.textTertiary)
                        .frame(width: 20)
                    
                    TextField("Search by @username...", text: $searchText)
                        .font(PSTypography.body)
                        .autocapitalization(.none)
                        .autocorrectionDisabled()
                        .focused($isSearchFieldFocused)
                        .textInputAutocapitalization(.never)
                        .submitLabel(.search)
                        .onChange(of: searchText) { oldValue, newValue in
                            Task.detached(priority: .userInitiated) { @MainActor in
                                await performDebouncedSearch(query: newValue)
                            }
                        }
                        .onSubmit {
                            Task.detached(priority: .userInitiated) { @MainActor in
                                await performDebouncedSearch(query: searchText, immediate: true)
                            }
                        }
                    
                    if isSearching {
                        ProgressView()
                            .scaleEffect(0.8)
                            .tint(PSColors.primary)
                            .frame(width: 20, height: 20)
                    } else if !searchText.isEmpty {
                        Button(action: { 
                            searchText = ""
                            searchResults = []
                            hasSearched = false
                            searchError = nil
                        }) {
                            Image(systemName: "xmark.circle.fill")
                                .foregroundColor(PSColors.textTertiary)
                                .frame(width: 24, height: 24)
                        }
                        .buttonStyle(PlainButtonStyle())
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 14)
                .background(PSColors.cardBackground)
                .cornerRadius(12)
                .contentShape(Rectangle())
                .padding(.horizontal)
                .padding(.top, 16)
                
                // Results or empty state
                if !searchResults.isEmpty {
                    List {
                        ForEach(searchResults) { user in
                            Button(action: {
                                Task.detached(priority: .userInitiated) { @MainActor in
                                    dismiss()
                                    await onSelect([user.id])
                                }
                            }) {
                                UserSearchRow(user: user)
                            }
                            .listRowBackground(PSColors.background)
                            .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
                        }
                    }
                    .listStyle(.plain)
                    .scrollDismissesKeyboard(.interactively)
                } else if let error = searchError {
                    VStack(spacing: 16) {
                        Image(systemName: "exclamationmark.triangle")
                            .font(.system(size: 48))
                            .foregroundColor(PSColors.error)
                        
                        Text("Search Error")
                            .font(PSTypography.headline)
                            .foregroundColor(PSColors.textPrimary)
                        
                        Text(error)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal)
                        
                        Button(action: {
                            searchError = nil
                            Task.detached(priority: .userInitiated) { @MainActor in
                                await performDebouncedSearch(query: searchText, immediate: true)
                            }
                        }) {
                            Text("Try Again")
                                .font(PSTypography.button)
                                .foregroundColor(PSColors.onPrimary)
                                .padding(.horizontal, 24)
                                .padding(.vertical, 12)
                                .background(PSColors.primary)
                                .cornerRadius(8)
                        }
                        .padding(.top, 8)
                    }
                    .padding(.top, 60)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if hasSearched && searchText.count >= 1 && !isSearching {
                    VStack(spacing: 16) {
                        Image(systemName: "person.slash")
                            .font(.system(size: 48))
                            .foregroundColor(PSColors.textTertiary)
                        
                        Text("No users found")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                        
                        Text("Try a different username")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textTertiary)
                    }
                    .padding(.top, 60)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    VStack(spacing: 16) {
                        Image(systemName: "person.badge.plus")
                            .font(.system(size: 48))
                            .foregroundColor(PSColors.textTertiary)
                        
                        Text("Search for users by their @username")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .multilineTextAlignment(.center)
                    }
                    .padding(.top, 60)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
            .background(PSColors.background)
            .navigationTitle("New Message")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
            .onDisappear {
                searchTask?.cancel()
                searchTask = nil
            }
        }
    }
    
    @MainActor
    private func performDebouncedSearch(query: String, immediate: Bool = false) async {
        let previousTask = searchTask
        searchTask = nil
        previousTask?.cancel()
        
        let trimmedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
        
        if trimmedQuery.isEmpty {
            searchResults = []
            hasSearched = false
            isSearching = false
            searchError = nil
            return
        }
        
        let debounceDelay: UInt64 = immediate ? 50_000_000 : 80_000_000
        
        let currentTask = Task(priority: .userInitiated) { @MainActor in
            try? await Task.sleep(nanoseconds: debounceDelay)
            
            guard !Task.isCancelled else { return }
            
            isSearching = true
            searchError = nil
            
            do {
                guard let accessToken = keychain.accessToken else {
                    isSearching = false
                    hasSearched = true
                    searchError = "Not authenticated. Please log in again."
                    return
                }
                
                let results = try await api.searchUsers(query: trimmedQuery, accessToken: accessToken)
                
                guard !Task.isCancelled else { return }
                
                searchResults = results
                hasSearched = true
                isSearching = false
                searchError = nil
            } catch {
                guard !Task.isCancelled else { return }
                
                let errorMessage: String
                if let apiError = error as? APIClient.APIError {
                    switch apiError {
                    case .unauthorized:
                        errorMessage = "Authentication failed. Please log in again."
                    case .networkError(let underlyingError):
                        errorMessage = "Network error: \(underlyingError.localizedDescription)"
                    case .serverError(let message):
                        errorMessage = "Server error: \(message)"
                    case .decodingError(let underlyingError):
                        errorMessage = "Error parsing response: \(underlyingError.localizedDescription)"
                    case .invalidURL:
                        errorMessage = "Invalid URL"
                    case .invalidResponse:
                        errorMessage = "Invalid server response"
                    case .httpError(let code, let message):
                        errorMessage = message ?? "HTTP error \(code)"
                    }
                } else {
                    errorMessage = error.localizedDescription
                }
                
                isSearching = false
                hasSearched = true
                searchError = errorMessage
                searchResults = []
            }
        }
        
        searchTask = currentTask
    }
}

#Preview {
    SocialTabView()
        .environmentObject(AppState())
}
