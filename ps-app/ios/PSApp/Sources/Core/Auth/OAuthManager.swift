import SwiftUI
import AuthenticationServices

/// Manages OAuth flows for connecting external services
@MainActor
class OAuthManager: NSObject, ObservableObject {
    static let shared = OAuthManager()
    
    @Published var isAuthenticating = false
    @Published var lastError: String?
    @Published var connectedIntegrations: [APIClient.ConnectedIntegration] = []
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    private var authSession: ASWebAuthenticationSession?
    private var currentContinuation: CheckedContinuation<OAuthResult, Error>?
    
    enum OAuthResult {
        case success(provider: String, email: String?, integrationId: String)
        case cancelled
        case error(String)
    }
    
    override private init() {
        super.init()
    }
    
    // MARK: - Start OAuth Flow
    
    /// Starts OAuth flow for a provider using ASWebAuthenticationSession
    func startOAuth(provider: String, integrationId: String? = nil, environmentId: String? = nil) async throws -> OAuthResult {
        guard let accessToken = keychain.accessToken else {
            throw APIClient.APIError.unauthorized
        }
        
        isAuthenticating = true
        lastError = nil
        
        defer { isAuthenticating = false }
        
        // Get auth URL from backend
        let startResponse = try await api.startOAuth(
            provider: provider,
            returnUrl: "psapp://oauth/callback",
            accessToken: accessToken,
            integrationId: integrationId,
            environmentId: environmentId
        )
        
        guard let authURL = URL(string: startResponse.authUrl) else {
            throw APIClient.APIError.invalidURL
        }
        
        // Start web authentication session
        return try await withCheckedThrowingContinuation { continuation in
            self.currentContinuation = continuation
            
            let session = ASWebAuthenticationSession(
                url: authURL,
                callbackURLScheme: "psapp"
            ) { [weak self] callbackURL, error in
                guard let self = self else { return }
                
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
                let result = self.parseCallbackURL(callbackURL)
                continuation.resume(returning: result)
            }
            
            session.presentationContextProvider = self
            session.prefersEphemeralWebBrowserSession = false
            
            self.authSession = session
            session.start()
        }
    }
    
    private func parseCallbackURL(_ url: URL) -> OAuthResult {
        // URL format: psapp://oauth/callback?provider=...&email=...&integrationId=...
        // or psapp://oauth/error?error=...
        
        let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        let queryItems = components?.queryItems ?? []
        
        if url.host == "oauth" && url.path.contains("error") {
            let error = queryItems.first(where: { $0.name == "error" })?.value ?? "Unknown error"
            return .error(error)
        }
        
        let provider = queryItems.first(where: { $0.name == "provider" })?.value ?? ""
        let email = queryItems.first(where: { $0.name == "email" })?.value
        let integrationId = queryItems.first(where: { $0.name == "integrationId" })?.value ?? ""
        
        return .success(provider: provider, email: email, integrationId: integrationId)
    }
    
    // MARK: - Fetch Integrations
    
    func fetchIntegrations() async {
        guard let accessToken = keychain.accessToken else {
            return
        }
        
        do {
            connectedIntegrations = try await api.getIntegrations(accessToken: accessToken)
        } catch {
            lastError = error.localizedDescription
        }
    }
    
    func isConnected(provider: String) -> Bool {
        connectedIntegrations.first(where: { 
            $0.provider.lowercased() == provider.lowercased() && $0.isConnected 
        }) != nil
    }
}

// MARK: - ASWebAuthenticationPresentationContextProviding

extension OAuthManager: ASWebAuthenticationPresentationContextProviding {
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        // Get the first window scene's window
        guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
              let window = scene.windows.first else {
            return UIWindow()
        }
        return window
    }
}

