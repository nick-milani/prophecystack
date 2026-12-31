import SwiftUI

struct HomeView: View {
    @StateObject private var prophecyManager = ProphecyManager.shared
    @StateObject private var authManager = AuthManager.shared
    @EnvironmentObject private var appState: AppState
    @State private var showingCreateSheet = false
    @State private var selectedTemplate: ProphecyTemplate?
    @State private var unreadNotificationCount = 0
    
    // Use real data if available, fallback to mock for development
    private var prophecies: [Prophecy] {
        #if DEBUG
        // Use mock data when not authenticated (for UI development)
        if !authManager.isAuthenticated {
            return MockData.prophecies
        }
        #endif
        return prophecyManager.prophecies
    }
    
    var body: some View {
        ZStack {
            PSColors.background
                .ignoresSafeArea()
            
            if prophecyManager.isLoading && prophecies.isEmpty {
                // Loading state
                VStack(spacing: 16) {
                    ProgressView()
                        .tint(PSColors.primary)
                    Text("Loading prophecies...")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                }
            } else {
                ScrollView {
                    VStack(spacing: 16) {
                        // Mascot Header
                        mascotHeader
                            .padding(.top, 4)
                        
                        // Results Feed or Empty State
                        if prophecies.isEmpty {
                            emptyStateWithCTA
                        } else {
                            resultsFeedSection
                        }
                    }
                    .padding(.bottom, 100)
                }
                .scrollIndicators(.hidden)
                .refreshable {
                    await prophecyManager.refresh()
                }
            }
            
        }
        .navigationBarHidden(true)
        .sheet(isPresented: $showingCreateSheet) {
            CreateProphecyView(selectedTemplate: selectedTemplate)
        }
        .onChange(of: showingCreateSheet) { _, isShowing in
            if !isShowing {
                selectedTemplate = nil
            }
        }
        .task {
            // Fetch prophecies when view appears (if authenticated)
            if authManager.isAuthenticated && prophecyManager.prophecies.isEmpty {
                await prophecyManager.fetchProphecies()
            }
        }
    }
    
    // MARK: - Mascot Header
    
    private var mascotHeader: some View {
        ZStack {
            // Centered content
            VStack(spacing: 8) {
                Image("MascotHead")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 100, height: 100)
                
                Text("> PS")
                    .font(.system(size: 22, weight: .bold, design: .monospaced))
                    .foregroundColor(PSColors.primary)
                    .tracking(2)
            }
            
            // Notification bell - top right
            HStack {
                Spacer()
                
                Button(action: {
                    appState.homePath.append(.notifications)
                    unreadNotificationCount = 0 // Optimistic UI
                }) {
                    ZStack(alignment: .topTrailing) {
                        Image(systemName: "bell.fill")
                            .font(.system(size: 20))
                            .foregroundColor(PSColors.textSecondary)
                            .padding(12)
                            .background(PSColors.cardBackground)
                            .clipShape(Circle())
                            .shadow(color: Color.black.opacity(0.1), radius: 4, x: 0, y: 2)
                        
                        if unreadNotificationCount > 0 {
                            NotificationBadge(count: unreadNotificationCount)
                                .offset(x: 6, y: -6)
                        }
                    }
                }
                .padding(.trailing, 16)
            }
            .frame(maxWidth: .infinity)
        }
        .frame(maxWidth: .infinity)
        .task {
            await fetchUnreadCount()
        }
    }
    
    private func fetchUnreadCount() async {
        guard let token = KeychainHelper.shared.accessToken else { return }
        do {
            let notifications = try await APIClient.shared.getNotifications(accessToken: token)
            unreadNotificationCount = notifications.filter { !$0.isRead }.count
        } catch {
            // Silently fail
        }
    }
    
    // MARK: - Results Feed
    
    private var resultsFeedSection: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Your Prophecies")
                .font(PSTypography.title3)
                .foregroundColor(PSColors.textPrimary)
                .padding(.horizontal)
            
            LazyVStack(spacing: 16) {
                ForEach(prophecies) { prophecy in
                    ProphecyResultCard(prophecy: prophecy, onHeaderTap: {
                        appState.homePath.append(.prophecyDetail(prophecy))
                    })
                }
            }
            .padding(.horizontal)
        }
    }
    
    // MARK: - Empty State with CTA
    
    private var emptyStateWithCTA: some View {
        VStack(spacing: 24) {
            Spacer()
                .frame(height: 40)
            
            Text("No prophecies yet")
                .font(PSTypography.title2)
                .foregroundColor(PSColors.textPrimary)
            
            Text("Create your first prophecy and let\nThe Prophet automate your life")
                .font(PSTypography.body)
                .foregroundColor(PSColors.textSecondary)
                .multilineTextAlignment(.center)
            
            Button(action: { showingCreateSheet = true }) {
                HStack(spacing: 8) {
                    Image(systemName: "sparkles")
                        .font(.system(size: 16, weight: .medium))
                    Text("Create Your First Prophecy")
                        .font(PSTypography.button)
                }
                .foregroundColor(PSColors.onPrimary)
                .padding(.horizontal, 28)
                .padding(.vertical, 16)
                .background(PSColors.primary)
                .cornerRadius(16)
                .shadow(color: PSColors.primary.opacity(0.3), radius: 8, x: 0, y: 4)
            }
            .padding(.top, 8)
            
            Spacer()
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 32)
    }
    
}

// MARK: - Template Pill Button

struct TemplatePillButton: View {
    let template: ProphecyTemplate
    let action: () -> Void
    
    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Image(systemName: template.sfSymbol)
                    .font(.system(size: 14, weight: .medium))
                    .foregroundColor(PSColors.primary)
                
                Text(template.name)
                    .font(PSTypography.subheadline)
                    .foregroundColor(PSColors.textPrimary)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(PSColors.cardBackground)
            .cornerRadius(20)
            .overlay(
                RoundedRectangle(cornerRadius: 20)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }
}

// MARK: - Prophecy Result Card

struct ProphecyResultCard: View {
    let prophecy: Prophecy
    let onHeaderTap: () -> Void
    private let keychain = KeychainHelper.shared
    @EnvironmentObject var appState: AppState
    @State private var isRunning = false
    @State private var runSuccess = false
    @State private var runFailed = false
    @State private var errorMessage: String?
    @State private var showingDetail = false
    @State private var showingRunShareSheet = false
    @State private var selectedRunForDetail: ProphecyRun?
    @State private var shareCardImage: UIImage?
    @State private var isGeneratingShareImage = false
    
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Header with icon and name - clickable to navigate to detail view
            Button(action: onHeaderTap) {
                HStack(spacing: 12) {
                // Emoji/Icon circle
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 40, height: 40)
                    
                    Text(prophecy.icon)
                        .font(.system(size: 18))
                }
                
                VStack(alignment: .leading, spacing: 2) {
                    Text(prophecy.name)
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                        .lineLimit(1)
                    
                    // Status badge
                    HStack(spacing: 4) {
                        Circle()
                            .fill(statusColor)
                            .frame(width: 6, height: 6)
                        Text(prophecy.status.displayText)
                            .font(.system(size: 11))
                            .foregroundColor(PSColors.textSecondary)
                    }
                }
                
                Spacer()
                
                    Image(systemName: "chevron.right")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundColor(PSColors.textTertiary)
                }
                .padding(16)
            }
            .buttonStyle(.plain)
            
            // Content area - show latest result or empty state
            if let latestRun = prophecy.runs.first {
                // Has results - use OutputStyleView to respect prophecy's outputStyle setting
                OutputStyleView(run: latestRun, outputStyle: prophecy.outputStyle, prophecyIcon: prophecy.icon, currentCarouselIndex: nil)
                    .contentShape(Rectangle()) // Make entire area tappable
                    .onTapGesture {
                        if latestRun.fullContent != nil && !latestRun.fullContent!.isEmpty {
                            selectedRunForDetail = latestRun
                        }
                    }
                
                // Footer with delivery info, timestamp, and share button
                HStack(spacing: 8) {
                    // Delivery indicator
                    if let delivery = latestRun.deliveredTo {
                        HStack(spacing: 4) {
                            Image(systemName: deliveryIcon(for: delivery))
                                .font(.system(size: 10))
                            Text("Also sent to \(delivery)")
                                .font(.system(size: 11))
                        }
                        .foregroundColor(PSColors.textTertiary)
                    }
                    
                    Spacer()
                    
                    // Share button
                    Button(action: {
                        prepareShare()
                    }) {
                        if isGeneratingShareImage {
                            ProgressView()
                                .progressViewStyle(CircularProgressViewStyle(tint: PSColors.primary))
                                .scaleEffect(0.7)
                                .frame(width: 24, height: 24)
                        } else {
                            Image(systemName: "square.and.arrow.up")
                                .font(.system(size: 12, weight: .medium))
                                .foregroundColor(PSColors.primary)
                                .padding(6)
                        }
                    }
                    .disabled(isGeneratingShareImage)
                    
                    // Timestamp
                    if let lastRun = prophecy.lastRun {
                        Text(lastRun.timeAgoDisplay)
                            .font(.system(size: 11, weight: .medium))
                            .foregroundColor(PSColors.textTertiary)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 10)
            } else {
                // No results yet - show empty state
                VStack(spacing: 8) {
                    HStack(spacing: 8) {
                        Image(systemName: "clock.arrow.circlepath")
                            .font(.system(size: 14))
                            .foregroundColor(PSColors.textTertiary)
                        
                        Text("Waiting for first run...")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textTertiary)
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .padding(.horizontal, 16)
            }
            
            // Schedule & Run Now footer
            Divider()
                .background(PSColors.cardBorder)
            
            HStack(spacing: 12) {
                // Schedule info
                if let schedule = prophecy.schedule {
                    HStack(spacing: 6) {
                        Image(systemName: "clock")
                            .font(.system(size: 12))
                        Text(schedule)
                            .font(.system(size: 12))
                    }
                    .foregroundColor(PSColors.textSecondary)
                } else {
                    HStack(spacing: 6) {
                        Image(systemName: "hand.tap")
                            .font(.system(size: 12))
                        Text("On demand")
                            .font(.system(size: 12))
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
                
                Spacer()
                
                // Run Now button (changes based on state)
                Button(action: runNow) {
                    HStack(spacing: 4) {
                        if isRunning {
                            ProgressView()
                                .progressViewStyle(CircularProgressViewStyle(tint: PSColors.primary))
                                .scaleEffect(0.6)
                        } else if runSuccess {
                            Image(systemName: "checkmark")
                                .font(.system(size: 10, weight: .bold))
                        } else if runFailed {
                            Image(systemName: "arrow.clockwise")
                                .font(.system(size: 10, weight: .bold))
                        } else {
                            Image(systemName: "play.fill")
                                .font(.system(size: 10))
                        }
                        Text(runSuccess ? "Done!" : (runFailed ? "Retry" : "Run"))
                            .font(.system(size: 11, weight: .medium))
                    }
                    .foregroundColor(runSuccess ? PSColors.primary : (runFailed ? PSColors.error : PSColors.textSecondary))
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(runFailed ? PSColors.error.opacity(0.1) : PSColors.background)
                    .cornerRadius(12)
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(runSuccess ? PSColors.primary.opacity(0.5) : (runFailed ? PSColors.error.opacity(0.5) : PSColors.cardBorder), lineWidth: 1)
                    )
                }
                .disabled(isRunning || runSuccess)
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            
            // Share sheet for run
            .sheet(isPresented: $showingRunShareSheet) {
                if let latestRun = prophecy.runs.first {
                    RunShareSheet(run: latestRun, prophecyName: prophecy.name, prophecyIcon: prophecy.icon, cardImage: shareCardImage)
                }
            }
            // Run detail sheet (for full content)
            .sheet(item: $selectedRunForDetail) { run in
                RunDetailView(run: run, prophecyId: prophecy.id, prophecyName: prophecy.name, outputStyle: prophecy.outputStyle, prophecyIcon: prophecy.icon)
                    .environmentObject(appState)
            }
            
            // Error banner (shown when run fails)
            if runFailed, let error = errorMessage {
                VStack(spacing: 0) {
                    Divider()
                        .background(PSColors.error.opacity(0.3))
                    
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 8) {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .font(.system(size: 14))
                                .foregroundColor(PSColors.error)
                            
                            Text("Run Failed")
                                .font(PSTypography.captionBold)
                                .foregroundColor(PSColors.error)
                            
                            Spacer()
                            
                            Button(action: dismissError) {
                                Image(systemName: "xmark")
                                    .font(.system(size: 10, weight: .bold))
                                    .foregroundColor(PSColors.textTertiary)
                                    .padding(4)
                            }
                        }
                        
                        Text(error)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                            .lineLimit(2)
                        
                        HStack(spacing: 12) {
                            // Retry button
                            Button(action: runNow) {
                                HStack(spacing: 4) {
                                    Image(systemName: "arrow.clockwise")
                                        .font(.system(size: 11))
                                    Text("Try Again")
                                        .font(.system(size: 12, weight: .medium))
                                }
                                .foregroundColor(PSColors.error)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 6)
                                .background(PSColors.error.opacity(0.1))
                                .cornerRadius(8)
                            }
                            .buttonStyle(.plain)
                            
                            // Debug button
                            Button(action: { showingDetail = true }) {
                                HStack(spacing: 4) {
                                    Image(systemName: "magnifyingglass")
                                        .font(.system(size: 11))
                                    Text("View Details")
                                        .font(.system(size: 12, weight: .medium))
                                }
                                .foregroundColor(PSColors.textSecondary)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 6)
                                .background(PSColors.background)
                                .cornerRadius(8)
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8)
                                        .stroke(PSColors.cardBorder, lineWidth: 1)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(12)
                    .background(PSColors.error.opacity(0.05))
                }
            }
        }
        .background(PSColors.cardBackground)
        .cornerRadius(16)
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(runFailed ? PSColors.error.opacity(0.3) : PSColors.cardBorder, lineWidth: runFailed ? 1.5 : 1)
        )
        .sheet(isPresented: $showingDetail) {
            NavigationStack {
                ProphecyDetailView(initialProphecy: prophecy)
            }
        }
    }
    
    private func dismissError() {
        withAnimation(.easeOut(duration: 0.2)) {
            runFailed = false
            errorMessage = nil
        }
    }
    
    private func runNow() {
        Task {
            // Clear previous error state
            withAnimation(.easeOut(duration: 0.15)) {
                runFailed = false
                errorMessage = nil
            }
            
            isRunning = true
            
            guard let accessToken = keychain.accessToken else {
                showError("Not authenticated. Please log in again.")
                isRunning = false
                return
            }
            
            do {
                let response = try await APIClient.shared.executeProphecy(
                    prophecyId: prophecy.id,
                    accessToken: accessToken
                )
                
                if response.success {
                    runSuccess = true
                    
                    // Let user see the success state for a moment
                    try? await Task.sleep(nanoseconds: 1_500_000_000)
                    runSuccess = false
                    
                    // Refresh prophecies in background AFTER user has seen the result
                    // Use a slight delay so the UI doesn't immediately jump
                    Task {
                        try? await Task.sleep(nanoseconds: 500_000_000)
                        await ProphecyManager.shared.fetchProphecies()
                    }
                } else {
                    // API returned success: false
                    showError(response.error ?? "The prophecy could not be executed. Check the details for more info.")
                }
            } catch let apiError as APIClient.APIError {
                // Handle specific API errors
                switch apiError {
                case .serverError(let message):
                    showError(message)
                case .networkError:
                    showError("Network error. Please check your connection and try again.")
                case .decodingError:
                    showError("Unexpected response from server.")
                case .unauthorized:
                    showError("Session expired. Please log in again.")
                default:
                    showError("Something went wrong. Please try again.")
                }
            } catch {
                showError(error.localizedDescription)
            }
            
            isRunning = false
        }
    }
    
    private func showError(_ message: String) {
        withAnimation(.spring(response: 0.3)) {
            runFailed = true
            errorMessage = message
        }
        
        // Provide haptic feedback
        let generator = UINotificationFeedbackGenerator()
        generator.notificationOccurred(.error)
    }
    
    private var statusColor: Color {
        switch prophecy.status {
        case .active: return PSColors.primary
        case .paused: return .orange
        case .error: return PSColors.error
        case .draft: return PSColors.textTertiary
        case .archived: return PSColors.textTertiary
        }
    }
    
    
    private func deliveryIcon(for delivery: String) -> String {
        switch delivery.lowercased() {
        case "email": return "envelope.fill"
        case "sms", "text": return "message.fill"
        case "slack": return "number.square.fill"
        default: return "paperplane.fill"
        }
    }
    
    private func prepareShare() {
        guard let latestRun = prophecy.runs.first else { return }
        
        // Reset previous image
        shareCardImage = nil
        isGeneratingShareImage = true
        
        Task {
            // Pre-load images for sharing
            var preloadedImages: [UIImage] = []
            
            // For carousel/grid: ONLY use item images (order matters for index matching)
            if (prophecy.outputStyle == .carousel || prophecy.outputStyle == .grid), let items = latestRun.items, !items.isEmpty {
                let itemImageUrls = items.compactMap { $0.image }
                if !itemImageUrls.isEmpty {
                    preloadedImages = await ImagePreloader.loadImages(from: itemImageUrls)
                }
            }
            // For other styles: use run.images
            else if let imageUrls = latestRun.images, !imageUrls.isEmpty {
                preloadedImages = await ImagePreloader.loadImages(from: imageUrls)
            }
            
            // Generate image on main thread
            await MainActor.run {
                let cardView = ShareableRunCardView(
                    run: latestRun,
                    prophecyName: prophecy.name,
                    prophecyIcon: prophecy.icon,
                    outputStyle: prophecy.outputStyle,
                    preloadedImages: preloadedImages,
                    imagePosition: prophecy.imagePosition
                )
                
                // Generate image
                let generatedImage = cardView.renderToImage()
                
                // Update state and show share sheet
                shareCardImage = generatedImage
                isGeneratingShareImage = false
                showingRunShareSheet = true
            }
        }
    }
}

// MARK: - Result Item View

struct ResultItemView: View {
    let item: ResultItem
    
    var body: some View {
        VStack(spacing: 6) {
            ZStack {
                RoundedRectangle(cornerRadius: 12)
                    .fill(PSColors.background)
                    .frame(width: 60, height: 60)
                
                // Use emoji if available, otherwise SF Symbol
                if let emoji = item.emoji {
                    Text(emoji)
                        .font(.system(size: 28))
                } else {
                    Image(systemName: item.icon)
                        .font(.system(size: 24))
                        .foregroundColor(PSColors.textPrimary)
                }
            }
            
            VStack(spacing: 1) {
                Text(item.label)
                    .font(.system(size: 11, weight: .medium))
                    .foregroundColor(PSColors.textPrimary)
                    .lineLimit(1)
                
                if let sublabel = item.sublabel {
                    Text(sublabel)
                        .font(.system(size: 9))
                        .foregroundColor(PSColors.textTertiary)
                }
            }
        }
    }
}

// MARK: - Status Badge

struct StatusBadge: View {
    let status: ProphecyStatus
    
    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: status.icon)
                .font(.system(size: 10))
            Text(status.displayText)
                .font(PSTypography.captionBold)
        }
        .foregroundColor(statusColor)
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(statusColor.opacity(0.15))
        .cornerRadius(8)
    }
    
    private var statusColor: Color {
        switch status {
        case .active: return PSColors.primary
        case .paused: return PSColors.textSecondary
        case .error: return PSColors.error
        case .draft: return PSColors.textTertiary
        case .archived: return PSColors.textTertiary
        }
    }
}

// MARK: - Notification Badge

struct NotificationBadge: View {
    let count: Int
    
    private var displayText: String {
        if count <= 99 {
            return "\(count)"
        } else {
            return "99+"
        }
    }
    
    private var isSingleDigit: Bool {
        count <= 9
    }
    
    var body: some View {
        Text(displayText)
            .font(.system(size: isSingleDigit ? 11 : 10, weight: .bold))
            .foregroundColor(.white)
            .frame(width: isSingleDigit ? 18 : nil, height: 18)
            .padding(.horizontal, isSingleDigit ? 0 : 6)
            .background(PSColors.error)
            .clipShape(Capsule()) // Capsule automatically becomes circle when width == height
            .overlay(
                Capsule()
                    .stroke(PSColors.background, lineWidth: 2)
            )
    }
}

#Preview {
    HomeView()
        .environmentObject(AppState())
}

