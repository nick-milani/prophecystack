import SwiftUI

struct ContentView: View {
    @EnvironmentObject var appState: AppState
    @EnvironmentObject var deepLinkManager: DeepLinkManager
    @ObservedObject private var authManager = AuthManager.shared
    @StateObject private var prophecyManager = ProphecyManager.shared
    
    var body: some View {
        Group {
            if authManager.isLoading {
                // Splash screen while checking auth
                SplashView()
            } else if authManager.isAuthenticated {
                // Main app
                MainTabView()
            } else {
                // Auth flow
                WelcomeView()
            }
        }
        .animation(.easeInOut(duration: 0.3), value: authManager.isAuthenticated)
        .animation(.easeInOut(duration: 0.3), value: authManager.isLoading)
        .onChange(of: authManager.isAuthenticated) { _, newValue in
            print("[ContentView] Auth state changed to: \(newValue)")
            if newValue {
                // Request push notification permissions
                Task {
                    // First check current status
                    await PushNotificationManager.shared.checkAuthorizationStatus()
                    // Then request if needed
                    let granted = await PushNotificationManager.shared.requestPermission()
                    print("[ContentView] Push permission granted: \(granted)")
                }
                
                if authManager.isFirstLogin {
                    // Fetch prophecies to determine initial tab
                    Task {
                        await prophecyManager.fetchProphecies()
                        await MainActor.run {
                            // Only go to Create if user has no prophecies yet
                            if prophecyManager.prophecies.isEmpty {
                                appState.selectedTab = .create
                            } else {
                                appState.selectedTab = .home
                            }
                            authManager.isFirstLogin = false
                            
                            // Check for pending share after login
                            deepLinkManager.processPendingShare()
                        }
                    }
                }
            }
        }
        .task {
            // Check and request permission on app launch if authenticated
            if authManager.isAuthenticated {
                print("[ContentView] App launched with user authenticated, checking push permissions...")
                // Check current status first
                await PushNotificationManager.shared.checkAuthorizationStatus()
                // Request if not already authorized
                let granted = await PushNotificationManager.shared.requestPermission()
                print("[ContentView] Push permission after launch check: \(granted)")
            }
        }
        // Show share activation sheet when a share link is opened
        .sheet(isPresented: $deepLinkManager.showingShareActivation) {
            if let preview = deepLinkManager.currentSharePreview {
                ShareActivationView(
                    preview: preview,
                    onDismiss: {
                        deepLinkManager.dismissShareActivation()
                        // Go to home tab to see the new prophecy
                        appState.selectedTab = .home
                    }
                )
                .environmentObject(authManager)
            }
        }
        // Show username setup for OAuth users who don't have one
        .sheet(isPresented: .init(
            get: { authManager.isAuthenticated && authManager.needsUsername },
            set: { _ in } // Dismiss handled by SetUsernameView
        )) {
            SetUsernameView()
                .interactiveDismissDisabled() // Must set username to continue
        }
    }
}

// MARK: - Main Tab View

struct MainTabView: View {
    @EnvironmentObject var appState: AppState
    
    var body: some View {
        TabView(selection: $appState.selectedTab) {
            // Home tab with its own NavigationStack
            NavigationStack(path: $appState.homePath) {
                HomeView()
                    .navigationDestination(for: AppNavDestination.self) { destination in
                        destinationView(for: destination)
                    }
            }
            .tabItem {
                Label("Home", systemImage: "house.fill")
            }
            .tag(AppState.Tab.home)
            
            // Create tab with its own NavigationStack
            NavigationStack(path: $appState.createPath) {
                CreateProphecyView()
                    .navigationDestination(for: AppNavDestination.self) { destination in
                        destinationView(for: destination)
                    }
            }
            .tabItem {
                Label("Create", systemImage: "plus.circle.fill")
            }
            .tag(AppState.Tab.create)
            
            // Social/Messages tab with its own NavigationStack
            NavigationStack(path: $appState.socialPath) {
                SocialTabView()
                    .navigationDestination(for: AppNavDestination.self) { destination in
                        destinationView(for: destination)
                    }
            }
            .tabItem {
                Label("Social", systemImage: "bubble.left.and.bubble.right.fill")
            }
            .tag(AppState.Tab.social)
            
            // Settings tab with its own NavigationStack
            NavigationStack(path: $appState.settingsPath) {
                SettingsView()
                    .navigationDestination(for: AppNavDestination.self) { destination in
                        destinationView(for: destination)
                    }
            }
            .tabItem {
                Label("Settings", systemImage: "gearshape.fill")
            }
            .tag(AppState.Tab.settings)
        }
        .tint(PSColors.primary)
    }
    
    @ViewBuilder
    private func destinationView(for destination: AppNavDestination) -> some View {
        switch destination {
        case .prophecyDetail(let prophecy):
            ProphecyDetailView(initialProphecy: prophecy)
        case .userProfile(let userId, let displayName):
            UserProfileView(userId: userId, displayName: displayName)
        case .chat(let conversation):
            ChatView(conversation: conversation)
        case .followingFeed:
            FollowingFeedContentView()
        case .notifications:
            NotificationsView()
        }
    }
}

// MARK: - Navigation Destination Enum

enum AppNavDestination: Hashable {
    case prophecyDetail(Prophecy)
    case userProfile(userId: String, displayName: String?)
    case chat(APIClient.DMConversation)
    case followingFeed
    case notifications
}

// Make Prophecy hashable for navigation
extension Prophecy: Hashable {
    public func hash(into hasher: inout Hasher) {
        hasher.combine(id)
    }
    
    public static func == (lhs: Prophecy, rhs: Prophecy) -> Bool {
        lhs.id == rhs.id
    }
}

// Make DMConversation hashable for navigation
extension APIClient.DMConversation: Hashable {
    public func hash(into hasher: inout Hasher) {
        hasher.combine(id)
    }
    
    public static func == (lhs: APIClient.DMConversation, rhs: APIClient.DMConversation) -> Bool {
        lhs.id == rhs.id
    }
}

// MARK: - Splash View

struct SplashView: View {
    var body: some View {
        ZStack {
            PSColors.background
                .ignoresSafeArea()
            
            VStack(spacing: 20) {
                // The Prophet mascot
                Image("MascotHead")
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                    .frame(width: 100, height: 100)
                
                // >PS Logo
                Text("> PS")
                    .font(.system(size: 24, weight: .bold, design: .monospaced))
                    .foregroundColor(PSColors.primary)
                    .tracking(2)
                
                ProgressView()
                    .tint(PSColors.primary)
            }
        }
    }
}

#Preview {
    ContentView()
        .environmentObject(AppState())
}

