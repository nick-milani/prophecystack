import Foundation
import SwiftUI
import AuthenticationServices

/// Authentication state manager
@MainActor
class AuthManager: ObservableObject {
    static let shared = AuthManager()
    
    @Published var isAuthenticated = false
    @Published var isLoading = true
    @Published var currentUser: APIClient.MobileUser?
    @Published var error: String?
    @Published var isGoogleLoading = false
    
    // Workspace support
    @Published var workspaces: [APIClient.Workspace] = []
    @Published var currentWorkspaceId: String? {
        didSet {
            if let id = currentWorkspaceId {
                UserDefaults.standard.set(id, forKey: "currentWorkspaceId")
            }
        }
    }
    
    var currentWorkspace: APIClient.Workspace? {
        workspaces.first(where: { $0.id == currentWorkspaceId }) ?? workspaces.first
    }
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    // Google OAuth session
    private var authSession: ASWebAuthenticationSession?
    
    private init() {
        // Check for existing session on init
        Task {
            await checkExistingSession()
        }
    }
    
    // MARK: - Public Methods
    
    func register(email: String, password: String, username: String, name: String?) async -> Bool {
        isLoading = true
        error = nil
        
        do {
            let response = try await api.register(email: email, password: password, username: username, name: name)
            saveTokens(response)
            currentUser = response.user
            isAuthenticated = true
            isFirstLogin = true // New user, go straight to create
            isLoading = false
            return true
        } catch let apiError as APIClient.APIError {
            error = apiError.localizedDescription
            isLoading = false
            return false
        } catch {
            self.error = "Registration failed. Please try again."
            isLoading = false
            return false
        }
    }
    
    @Published var isFirstLogin = false
    
    func login(email: String, password: String) async -> Bool {
        isLoading = true
        error = nil
        
        do {
            print("[AuthManager] Attempting login for: \(email)")
            let response = try await api.login(email: email, password: password)
            print("[AuthManager] Login successful, saving tokens")
            saveTokens(response)
            currentUser = response.user
            isAuthenticated = true
            isFirstLogin = true // Always go to create on login
            // Fetch workspaces after login
            await fetchWorkspaces()
            isLoading = false
            return true
        } catch let apiError as APIClient.APIError {
            print("[AuthManager] API Error: \(apiError.localizedDescription)")
            error = humanReadableLoginError(apiError)
            isLoading = false
            return false
        } catch {
            print("[AuthManager] Unknown error: \(error)")
            self.error = "Unable to connect. Please check your internet connection and try again."
            isLoading = false
            return false
        }
    }
    
    private func humanReadableLoginError(_ error: APIClient.APIError) -> String {
        switch error {
        case .unauthorized:
            return "Invalid email or password. Please check your credentials and try again."
        case .httpError(let code, let message):
            if code == 401 {
                return "Invalid email or password. Please check your credentials and try again."
            } else if code == 400 {
                return message ?? "Invalid request. Please check your information and try again."
            } else if code == 500 {
                return "Server error. Please try again in a moment."
            } else if let message = message {
                return message
            } else {
                return "Login failed. Please try again."
            }
        case .networkError(let underlyingError):
            let nsError = underlyingError as NSError
            if nsError.domain == NSURLErrorDomain {
                switch nsError.code {
                case NSURLErrorNotConnectedToInternet:
                    return "No internet connection. Please check your network and try again."
                case NSURLErrorTimedOut:
                    return "Connection timed out. Please try again."
                case NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost:
                    return "Cannot connect to server. Please check your internet connection."
                default:
                    return "Network error. Please check your connection and try again."
                }
            }
            return "Connection error. Please try again."
        case .decodingError:
            return "Invalid response from server. Please try again."
        case .invalidURL:
            return "Invalid request. Please try again."
        case .invalidResponse:
            return "Invalid server response. Please try again."
        case .serverError(let message):
            return message.isEmpty ? "Server error. Please try again." : message
        }
    }
    
    // MARK: - Google OAuth
    
    func loginWithGoogle() async -> Bool {
        isGoogleLoading = true
        error = nil
        
        do {
            // Get auth URL from backend
            print("[AuthManager] Getting Google auth URL...")
            let authUrl = try await api.getGoogleAuthUrl()
            print("[AuthManager] Got auth URL: \(authUrl.prefix(50))...")
            
            // Open in ASWebAuthenticationSession
            let result = await withCheckedContinuation { (continuation: CheckedContinuation<GoogleAuthResult, Never>) in
                Task { @MainActor in
                    guard let url = URL(string: authUrl) else {
                        continuation.resume(returning: .error("Invalid auth URL"))
                        return
                    }
                    
                    let session = ASWebAuthenticationSession(
                        url: url,
                        callbackURLScheme: "psapp"
                    ) { callbackURL, error in
                        if let error = error {
                            if (error as NSError).code == ASWebAuthenticationSessionError.canceledLogin.rawValue {
                                continuation.resume(returning: .cancelled)
                            } else {
                                continuation.resume(returning: .error(error.localizedDescription))
                            }
                            return
                        }
                        
                        guard let callbackURL = callbackURL else {
                            continuation.resume(returning: .error("No callback URL"))
                            return
                        }
                        
                        // Parse callback URL
                        print("[AuthManager] Callback URL: \(callbackURL)")
                        let components = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)
                        let queryItems = components?.queryItems ?? []
                        print("[AuthManager] Query items: \(queryItems.map { "\($0.name)=\($0.value?.prefix(20) ?? "nil")" })")
                        
                        // Check for error in query params (error could be in path or query)
                        if let errorParam = queryItems.first(where: { $0.name == "error" })?.value {
                            print("[AuthManager] Error from callback: \(errorParam)")
                            continuation.resume(returning: .error(self.humanReadableGoogleError(errorParam)))
                            return
                        }
                        
                        // Success - extract tokens
                        let accessToken = queryItems.first(where: { $0.name == "accessToken" })?.value
                        let refreshToken = queryItems.first(where: { $0.name == "refreshToken" })?.value
                        let email = queryItems.first(where: { $0.name == "email" })?.value
                        
                        print("[AuthManager] accessToken present: \(accessToken != nil), refreshToken present: \(refreshToken != nil)")
                        
                        if let accessToken = accessToken, let refreshToken = refreshToken {
                            continuation.resume(returning: .success(
                                accessToken: accessToken,
                                refreshToken: refreshToken,
                                email: email
                            ))
                        } else {
                            continuation.resume(returning: .error("Missing tokens in callback URL"))
                        }
                    }
                    
                    session.presentationContextProvider = GoogleAuthContextProvider.shared
                    session.prefersEphemeralWebBrowserSession = false
                    
                    self.authSession = session
                    session.start()
                }
            }
            
            // Handle result
            switch result {
            case .success(let accessToken, let refreshToken, let email):
                // Save tokens
                keychain.accessToken = accessToken
                keychain.refreshToken = refreshToken
                keychain.userEmail = email
                
                // Fetch user info
                if let token = keychain.accessToken {
                    currentUser = try? await api.getCurrentUser(accessToken: token)
                    keychain.userId = currentUser?.id
                }
                
                isAuthenticated = true
                isFirstLogin = true
                await fetchWorkspaces()
                isGoogleLoading = false
                return true
                
            case .cancelled:
                isGoogleLoading = false
                return false
                
            case .error(let message):
                error = message
                isGoogleLoading = false
                return false
            }
        } catch let apiError as APIClient.APIError {
            print("[AuthManager] Google auth API error: \(apiError)")
            self.error = apiError.localizedDescription
            isGoogleLoading = false
            return false
        } catch {
            print("[AuthManager] Google auth error: \(error)")
            self.error = "Failed to start Google Sign-In: \(error.localizedDescription)"
            isGoogleLoading = false
            return false
        }
    }
    
    private func humanReadableGoogleError(_ error: String) -> String {
        switch error {
        case "not_approved":
            return "Your email isn't approved yet. Please join the waitlist."
        case "account_deleted":
            return "This account has been deleted. Please contact support."
        case "no_email":
            return "Couldn't get your email from Google. Please try again."
        case "token_exchange_failed":
            return "Authentication failed. Please try again."
        case "server_config":
            return "Server configuration error. Please contact support."
        case "userinfo_failed":
            return "Couldn't get your info from Google. Please try again."
        case "server_error":
            return "Server error occurred. Please try again."
        default:
            return "Google Sign-In failed: \(error)"
        }
    }
    
    private enum GoogleAuthResult {
        case success(accessToken: String, refreshToken: String, email: String?)
        case cancelled
        case error(String)
    }
    
    func logout() async {
        isLoading = true
        
        // Try to logout on server (ignore errors)
        if let token = keychain.accessToken {
            try? await api.logout(accessToken: token)
        }
        
        // Clear local state
        keychain.clearAll()
        currentUser = nil
        isAuthenticated = false
        isLoading = false
    }
    
    func refreshSession() async -> Bool {
        guard let refreshToken = keychain.refreshToken else {
            return false
        }
        
        do {
            let response = try await api.refreshToken(refreshToken)
            saveTokens(response)
            
            // Optionally update user info
            if let token = keychain.accessToken {
                currentUser = try? await api.getCurrentUser(accessToken: token)
            }
            
            return true
        } catch {
            // Refresh failed - clear session
            keychain.clearAll()
            return false
        }
    }
    
    func fetchWorkspaces() async {
        guard let token = keychain.accessToken else { return }
        
        do {
            workspaces = try await api.getWorkspaces(accessToken: token)
            
            // Restore saved workspace or use first one
            if let savedId = UserDefaults.standard.string(forKey: "currentWorkspaceId"),
               workspaces.contains(where: { $0.id == savedId }) {
                currentWorkspaceId = savedId
            } else {
                currentWorkspaceId = workspaces.first?.id
            }
        } catch {
            print("[AuthManager] Failed to fetch workspaces: \(error)")
        }
    }
    
    func switchWorkspace(to workspaceId: String) {
        currentWorkspaceId = workspaceId
        // Notify ProphecyManager to refresh
        Task {
            await ProphecyManager.shared.refresh()
        }
    }
    
    /// Refresh current user info from the server
    func refreshCurrentUser() {
        Task {
            guard let accessToken = keychain.accessToken else { return }
            
            do {
                currentUser = try await api.getCurrentUser(accessToken: accessToken)
                keychain.userId = currentUser?.id
            } catch {
                print("[AuthManager] Failed to refresh user: \(error)")
            }
        }
    }
    
    /// Check if user needs to set username (for OAuth users)
    var needsUsername: Bool {
        currentUser?.needsUsername == true
    }
    
    // MARK: - Private Methods
    
    private func checkExistingSession() async {
        isLoading = true
        
        // Check if we have tokens
        guard let accessToken = keychain.accessToken else {
            isLoading = false
            return
        }
        
        // Try to get current user
        do {
            currentUser = try await api.getCurrentUser(accessToken: accessToken)
            isAuthenticated = true
            // Fetch workspaces after authentication
            await fetchWorkspaces()
        } catch APIClient.APIError.unauthorized {
            // Token expired - try refresh
            if await refreshSession() {
                isAuthenticated = true
                await fetchWorkspaces()
            }
        } catch {
            // Other error - clear session
            keychain.clearAll()
        }
        
        isLoading = false
    }
    
    private func saveTokens(_ response: APIClient.AuthResponse) {
        keychain.accessToken = response.accessToken
        keychain.refreshToken = response.refreshToken
        keychain.userId = response.user?.id
        keychain.userEmail = response.user?.email
    }
}

// MARK: - Google Auth Context Provider

class GoogleAuthContextProvider: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = GoogleAuthContextProvider()
    
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
              let window = scene.windows.first else {
            return UIWindow()
        }
        return window
    }
}

