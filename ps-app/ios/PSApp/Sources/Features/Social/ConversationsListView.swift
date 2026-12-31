import SwiftUI

struct ConversationsListView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var conversations: [APIClient.DMConversation] = []
    @State private var isLoading = true
    @State private var error: String?
    @State private var showingNewConversation = false
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        ZStack {
            PSColors.background
                .ignoresSafeArea()
            
            Group {
                if isLoading && conversations.isEmpty {
                    ProgressView()
                        .tint(PSColors.primary)
                } else if conversations.isEmpty {
                    emptyState
                } else {
                    conversationsList
                }
            }
        }
        .navigationTitle("Messages")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Button(action: { showingNewConversation = true }) {
                    Image(systemName: "square.and.pencil")
                        .foregroundColor(PSColors.primary)
                }
            }
        }
        .toolbarBackground(PSColors.background, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .sheet(isPresented: $showingNewConversation) {
            NewConversationView { participantIds in
                await startConversation(with: participantIds)
            }
        }
        .task {
            // Small delay to allow view to fully render before loading
            try? await Task.sleep(nanoseconds: 100_000_000) // 100ms
            await loadConversations()
        }
    }
    
    private var emptyState: some View {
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
    
    private var conversationsList: some View {
        List {
            ForEach(conversations) { conversation in
                NavigationLink {
                    ChatView(conversation: conversation)
                } label: {
                    ConversationRow(conversation: conversation)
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
    
    private func loadConversations() async {
        guard let accessToken = keychain.accessToken else {
            await MainActor.run {
                isLoading = false
            }
            return
        }
        
        await MainActor.run {
            isLoading = true
            error = nil
        }
        
        // Small delay to allow UI to update before network request
        try? await Task.sleep(nanoseconds: 50_000_000) // 50ms
        
        do {
            let fetchedConversations = try await api.getConversations(accessToken: accessToken)
            await MainActor.run {
                conversations = fetchedConversations
                isLoading = false
            }
        } catch {
            await MainActor.run {
                self.error = error.localizedDescription
                isLoading = false
            }
        }
    }
    
    private func startConversation(with participantIds: [String]) async {
        guard let accessToken = keychain.accessToken else { return }
        
        do {
            _ = try await api.createConversation(participantIds: participantIds, accessToken: accessToken)
            await loadConversations()
        } catch {
            await MainActor.run {
                self.error = error.localizedDescription
            }
        }
    }
}

struct ConversationRow: View {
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
    
    private func timeAgo(from date: Date) -> String {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: date, relativeTo: Date())
    }
}

struct NewConversationView: View {
    @Environment(\.dismiss) private var dismiss
    let onSelect: ([String]) async -> Void
    
    @State private var searchText = ""
    @State private var searchResults: [APIClient.UserSearchResult] = []
    @State private var isSearching = false
    @State private var searchTask: Task<Void, Never>?
    @State private var hasSearched = false
    @State private var searchError: String?
    @State private var isViewReady = false
    @FocusState private var isSearchFieldFocused: Bool
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                // Search field - larger hit area for better UX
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
                            // Defer task creation to next run loop to avoid blocking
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
                .contentShape(Rectangle()) // Make entire area tappable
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
                    // Error state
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
                    
                    Spacer()
                } else if hasSearched && searchText.count >= 1 && !isSearching {
                    // No results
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
                    
                    Spacer()
                } else {
                    // Initial state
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
                    
                    Spacer()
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
            .onAppear {
                // Mark view as ready immediately - no delay needed
                isViewReady = true
            }
            .onDisappear {
                // Cancel any pending searches when view disappears
                searchTask?.cancel()
                searchTask = nil
            }
        }
    }
    
    @MainActor
    private func performDebouncedSearch(query: String, immediate: Bool = false) async {
        // Cancel any existing search task immediately (non-blocking)
        let previousTask = searchTask
        searchTask = nil
        previousTask?.cancel()
        
        let trimmedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
        
        // Clear results if query is empty - do this immediately
        if trimmedQuery.isEmpty {
            searchResults = []
            hasSearched = false
            isSearching = false
            searchError = nil
            return
        }
        
        // For immediate searches (on submit), use shorter debounce
        let debounceDelay: UInt64 = immediate ? 50_000_000 : 80_000_000 // 50ms or 80ms (further reduced)
        
        // Create new search task with lower priority to avoid blocking
        let currentTask = Task(priority: .userInitiated) { @MainActor in
            // Small delay to debounce rapid typing
            try? await Task.sleep(nanoseconds: debounceDelay)
            
            // Check if cancelled
            guard !Task.isCancelled else {
                return
            }
            
            isSearching = true
            searchError = nil
            
            do {
                guard let accessToken = keychain.accessToken else {
                    isSearching = false
                    hasSearched = true
                    searchError = "Not authenticated. Please log in again."
                    return
                }
                
                // Perform search - this will run off main thread automatically
                let results = try await api.searchUsers(query: trimmedQuery, accessToken: accessToken)
                
                // Check if cancelled or query changed
                guard !Task.isCancelled else { return }
                
                // Update UI on main thread (we're already @MainActor)
                searchResults = results
                hasSearched = true
                isSearching = false
                searchError = nil
            } catch {
                guard !Task.isCancelled else { return }
                
                // Extract error message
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

struct UserSearchRow: View {
    let user: APIClient.UserSearchResult
    
    var body: some View {
        HStack(spacing: 12) {
            ProfilePictureView(
                url: user.profilePictureUrl,
                displayName: user.displayName ?? user.username ?? "User",
                size: 44
            )
            
            VStack(alignment: .leading, spacing: 2) {
                if let displayName = user.displayName {
                    Text(displayName)
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                }
                
                if let username = user.username {
                    Text("@\(username)")
                        .font(PSTypography.body)
                        .foregroundColor(user.displayName != nil ? PSColors.textSecondary : PSColors.textPrimary)
                }
                
                if let bio = user.bio, !bio.isEmpty {
                    Text(bio)
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textTertiary)
                        .lineLimit(1)
                }
                
                // Show follower count if available
                if let followersCount = user.followersCount, followersCount > 0 {
                    HStack(spacing: 4) {
                        Image(systemName: "person.2.fill")
                            .font(.system(size: 10))
                        Text("\(followersCount) follower\(followersCount == 1 ? "" : "s")")
                    }
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
                }
            }
            
            Spacer()
            
            Image(systemName: "chevron.right")
                .font(.system(size: 12))
                .foregroundColor(PSColors.textTertiary)
        }
        .padding(.vertical, 4)
    }
}

#Preview {
    NavigationStack {
        ConversationsListView()
    }
}
