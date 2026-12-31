import SwiftUI

struct ProfilesSearchView: View {
    @State private var searchText = ""
    @State private var searchResults: [APIClient.UserSearchResult] = []
    @State private var popularUsers: [APIClient.UserSearchResult] = []
    @State private var isSearching = false
    @State private var isLoadingPopular = true
    @State private var hasSearched = false
    @State private var searchError: String?
    @State private var searchTask: Task<Void, Never>?
    @FocusState private var isSearchFieldFocused: Bool
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    var body: some View {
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
            
            // Content
            if !searchText.isEmpty && !searchResults.isEmpty {
                // Search results
                List {
                    ForEach(searchResults) { user in
                        NavigationLink {
                            UserProfileView(userId: user.id, displayName: user.displayName ?? user.username ?? "User")
                        } label: {
                            UserSearchRow(user: user)
                        }
                        .listRowBackground(PSColors.background)
                        .listRowInsets(EdgeInsets(top: 8, leading: 16, bottom: 8, trailing: 16))
                    }
                }
                .listStyle(.plain)
                .scrollDismissesKeyboard(.interactively)
            } else if !searchText.isEmpty && hasSearched && !isSearching {
                // No search results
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
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .padding(.top, 40)
            } else if searchText.isEmpty {
                // Popular users (before search)
                if isLoadingPopular {
                    ProgressView()
                        .tint(PSColors.primary)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                        .padding(.top, 40)
                } else if !popularUsers.isEmpty {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 0) {
                            Text("Popular Users")
                                .font(PSTypography.headline)
                                .foregroundColor(PSColors.textPrimary)
                                .padding(.horizontal)
                                .padding(.top, 20)
                                .padding(.bottom, 12)
                            
                            ForEach(popularUsers) { user in
                                NavigationLink {
                                    UserProfileView(userId: user.id, displayName: user.displayName ?? user.username ?? "User")
                                } label: {
                                    UserSearchRow(user: user)
                                }
                                .padding(.horizontal)
                                .padding(.vertical, 8)
                                
                                Divider()
                                    .background(PSColors.cardBorder)
                                    .padding(.leading, 70)
                            }
                        }
                    }
                } else {
                    VStack(spacing: 16) {
                        Image(systemName: "person.2")
                            .font(.system(size: 48))
                            .foregroundColor(PSColors.textTertiary)
                        
                        Text("No popular users yet")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .padding(.top, 40)
                }
            }
        }
        .background(PSColors.background)
        .task {
            await loadPopularUsers()
        }
        .onDisappear {
            searchTask?.cancel()
            searchTask = nil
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
    
    private func loadPopularUsers() async {
        guard let accessToken = keychain.accessToken else {
            await MainActor.run {
                isLoadingPopular = false
            }
            return
        }
        
        do {
            let response = try await api.getPopularUsers(limit: 20, accessToken: accessToken)
            await MainActor.run {
                popularUsers = response.users
                isLoadingPopular = false
            }
        } catch {
            await MainActor.run {
                isLoadingPopular = false
            }
        }
    }
}

#Preview {
    NavigationStack {
        ProfilesSearchView()
    }
}
