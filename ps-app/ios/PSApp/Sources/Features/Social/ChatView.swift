import SwiftUI
import CryptoKit

struct ChatView: View {
    let conversation: APIClient.DMConversation
    
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var appState: AppState
    @State private var messages: [APIClient.DMMessage] = []
    @State private var decryptedMessages: [String: String] = [:] // messageId -> decryptedText (cached)
    @State private var messageText = ""
    @State private var isLoading = true
    @State private var isSending = false
    @State private var error: String?
    @State private var nextCursor: String?
    @State private var hasMore = false
    @State private var participantKeys: [String: String] = [:] // userId -> publicKey
    @State private var showingShareProphecy = false
    @State private var showingBlockConfirm = false
    @State private var showingReportSheet = false
    @State private var showingAcceptProphecy = false
    @State private var selectedMessageId: String?
    @State private var isBlocked = false
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    private let userDefaults = UserDefaults.standard
    
    // Key for storing deleted message IDs in UserDefaults (per conversation)
    private var deletedMessagesKey: String {
        "deletedMessages_\(conversation.id)"
    }
    
    // Get set of deleted message IDs for this conversation
    private var deletedMessageIds: Set<String> {
        Set(userDefaults.stringArray(forKey: deletedMessagesKey) ?? [])
    }
    
    // Store deleted message ID
    private func markMessageAsDeleted(_ messageId: String) {
        var deleted = deletedMessageIds
        deleted.insert(messageId)
        userDefaults.set(Array(deleted), forKey: deletedMessagesKey)
    }
    
    var body: some View {
        VStack(spacing: 0) {
            // Messages
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 12) {
                        if hasMore {
                            Button("Load earlier messages") {
                                Task { await loadMore() }
                            }
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.primary)
                            .padding(.vertical, 8)
                        }
                        
                        ForEach(messages) { message in
                            MessageBubble(
                                message: message,
                                decryptedText: decryptedMessages[message.id],
                                onProphecyShareTap: { messageId in
                                    selectedMessageId = messageId
                                    showingAcceptProphecy = true
                                },
                                onDelete: { messageId in
                                    Task {
                                        await deleteMessage(messageId)
                                    }
                                }
                            )
                            .id(message.id)
                        }
                    }
                    .padding()
                }
                .onChange(of: messages.count) { _, _ in
                    // Defer scroll to avoid blocking during message updates
                    Task { @MainActor in
                        try? await Task.sleep(nanoseconds: 50_000_000) // 50ms
                        if let lastMessage = messages.last {
                            withAnimation(.easeOut(duration: 0.2)) {
                                proxy.scrollTo(lastMessage.id, anchor: .bottom)
                            }
                        }
                    }
                }
            }
            
            // Input bar
            inputBar
        }
        .background(PSColors.background)
        .navigationTitle(conversationTitle)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .navigationBarTrailing) {
                Menu {
                    Button(action: { showingShareProphecy = true }) {
                        Label("Share Prophecy", systemImage: "sparkles")
                    }
                    
                    Divider()
                    
                    if !conversation.isGroup, let participant = conversation.participants.first {
                        if isBlocked {
                            Button(action: { unblockUser(participant.id) }) {
                                Label("Unblock User", systemImage: "hand.raised.slash")
                            }
                        } else {
                            Button(action: { showingBlockConfirm = true }) {
                                Label("Block User", systemImage: "hand.raised")
                            }
                        }
                        
                        Button(role: .destructive, action: { showingReportSheet = true }) {
                            Label("Report User", systemImage: "exclamationmark.triangle")
                        }
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .foregroundColor(PSColors.primary)
                }
            }
        }
        .alert("Block User?", isPresented: $showingBlockConfirm) {
            Button("Cancel", role: .cancel) { }
            Button("Block", role: .destructive) {
                if let participant = conversation.participants.first {
                    blockUser(participant.id)
                }
            }
        } message: {
            Text("They won't be able to send you messages. You can unblock them anytime.")
        }
        .sheet(isPresented: $showingReportSheet) {
            if let participant = conversation.participants.first {
                ReportUserSheet(
                    userId: participant.id,
                    displayName: participant.displayName ?? "User",
                    onDismiss: { showingReportSheet = false }
                )
            }
        }
        .toolbarBackground(PSColors.background, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .sheet(isPresented: $showingShareProphecy) {
            ShareProphecyToChatView { prophecy in
                await sendProphecyShare(prophecy)
            }
        }
        .sheet(isPresented: $showingAcceptProphecy) {
            if let messageId = selectedMessageId {
                AcceptSharedProphecyView(
                    conversationId: conversation.id,
                    messageId: messageId
                )
                .environmentObject(appState)
            }
        }
        .task {
            // Defer loading to allow view to fully render and avoid blocking gestures
            try? await Task.sleep(nanoseconds: 150_000_000) // 150ms
            await loadConversation()
            await checkBlockStatus()
        }
    }
    
    private func checkBlockStatus() async {
        guard let accessToken = keychain.accessToken,
              !conversation.isGroup,
              let participant = conversation.participants.first else { return }
        
        do {
            let status = try await api.getBlockStatus(userId: participant.id, accessToken: accessToken)
            await MainActor.run {
                isBlocked = status.blocked
            }
        } catch {
            print("Error checking block status: \(error)")
        }
    }
    
    private func blockUser(_ userId: String) {
        guard let accessToken = keychain.accessToken else { return }
        
        Task {
            do {
                _ = try await api.blockUser(userId: userId, accessToken: accessToken)
                await MainActor.run {
                    isBlocked = true
                }
            } catch {
                print("Error blocking user: \(error)")
            }
        }
    }
    
    private func unblockUser(_ userId: String) {
        guard let accessToken = keychain.accessToken else { return }
        
        Task {
            do {
                _ = try await api.unblockUser(userId: userId, accessToken: accessToken)
                await MainActor.run {
                    isBlocked = false
                }
            } catch {
                print("Error unblocking user: \(error)")
            }
        }
    }
    
    private var conversationTitle: String {
        if let title = conversation.title {
            return title
        }
        
        let names = conversation.participants.compactMap { $0.displayName ?? $0.profileSlug }
        if names.isEmpty {
            return "Chat"
        }
        return names.first ?? "Chat"
    }
    
    private var inputBar: some View {
        HStack(spacing: 12) {
            // Add prophecy button
            Button(action: { showingShareProphecy = true }) {
                Image(systemName: "sparkles")
                    .font(.system(size: 20))
                    .foregroundColor(PSColors.primary)
            }
            .frame(width: 36, height: 36)
            
            // Text input
            HStack {
                TextField("Message...", text: $messageText, axis: .vertical)
                    .font(PSTypography.body)
                    .lineLimit(1...5)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                
                if !messageText.isEmpty {
                    Button(action: sendMessage) {
                        Image(systemName: isSending ? "ellipsis" : "arrow.up.circle.fill")
                            .font(.system(size: 28))
                            .foregroundColor(PSColors.primary)
                    }
                    .disabled(isSending)
                }
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .background(PSColors.cardBackground)
            .cornerRadius(20)
            .overlay(
                RoundedRectangle(cornerRadius: 20)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
        }
        .padding(.horizontal)
        .padding(.vertical, 8)
        .background(PSColors.background)
    }
    
    private func loadConversation() async {
        guard let accessToken = keychain.accessToken else {
            await MainActor.run {
                isLoading = false
            }
            return
        }
        
        await MainActor.run {
            isLoading = true
        }
        
        do {
            let response = try await api.getConversation(id: conversation.id, accessToken: accessToken)
            
            // Filter out deleted messages
            let deletedIds = deletedMessageIds
            let filteredMessages = response.messages.filter { !deletedIds.contains($0.id) }
            
            // Decrypt messages off main thread
            var decrypted: [String: String] = [:]
            for message in filteredMessages {
                if let decryptedText = decryptMessage(message) {
                    decrypted[message.id] = decryptedText
                }
            }
            
            await MainActor.run {
                messages = filteredMessages
                decryptedMessages = decrypted
                nextCursor = response.nextCursor
                hasMore = response.hasMore
                
                // Store participant public keys for encryption
                for participant in response.conversation.participants {
                    if let key = participant.publicKey {
                        participantKeys[participant.id] = key
                    }
                }
                isLoading = false
            }
        } catch {
            await MainActor.run {
                self.error = error.localizedDescription
                isLoading = false
            }
        }
    }
    
    private func loadMore() async {
        guard let accessToken = keychain.accessToken, let cursor = nextCursor else { return }
        
        do {
            let response = try await api.getConversation(id: conversation.id, cursor: cursor, accessToken: accessToken)
            
            // Filter out deleted messages
            let deletedIds = deletedMessageIds
            let filteredMessages = response.messages.filter { !deletedIds.contains($0.id) }
            
            // Decrypt messages off main thread
            var decrypted: [String: String] = [:]
            for message in filteredMessages {
                if let decryptedText = decryptMessage(message) {
                    decrypted[message.id] = decryptedText
                }
            }
            
            await MainActor.run {
                messages.insert(contentsOf: filteredMessages, at: 0)
                decryptedMessages.merge(decrypted) { (_, new) in new }
                nextCursor = response.nextCursor
                hasMore = response.hasMore
            }
        } catch {
            await MainActor.run {
                self.error = error.localizedDescription
            }
        }
    }
    
    private func sendMessage() {
        guard !messageText.isEmpty, let accessToken = keychain.accessToken else { return }
        
        let text = messageText
        Task { @MainActor in
            messageText = ""
            isSending = true
        }
        
        Task {
            do {
                // Encrypt message for each participant
                let encrypted = encryptForParticipants(text)
                
                let response = try await api.sendMessage(
                    conversationId: conversation.id,
                    encryptedContent: encrypted,
                    accessToken: accessToken
                )
                
                // Decrypt new message off main thread
                let decryptedText = decryptMessage(response.message)
                
                await MainActor.run {
                    messages.append(response.message)
                    if let decrypted = decryptedText {
                        decryptedMessages[response.message.id] = decrypted
                    }
                    isSending = false
                }
            } catch {
                await MainActor.run {
                    self.error = error.localizedDescription
                    messageText = text // Restore on failure
                    isSending = false
                }
            }
        }
    }
    
    private func sendProphecyShare(_ prophecy: Prophecy) async {
        guard let accessToken = keychain.accessToken else { return }
        
        // Prevent multiple sends
        guard !isSending else { return }
        
        await MainActor.run {
            isSending = true
        }
        
        do {
            // Create share data
            let shareData = APIClient.DMMessage.ProphecyShareData(
                prophecyId: prophecy.id,
                name: prophecy.name,
                description: prophecy.description,
                icon: prophecy.icon,
                templateId: nil, // Will be extracted from prophecy settings by backend
                sourceIntegrationId: nil,
                primaryDestinationId: nil,
                notificationDestinationId: nil
            )
            
            // Encrypt a message like "Shared: [prophecy name]"
            let text = "Shared: \(prophecy.name)"
            let encrypted = encryptForParticipants(text)
            
            let response = try await api.sendMessage(
                conversationId: conversation.id,
                encryptedContent: encrypted,
                messageType: "prophecy_share",
                prophecyShareData: shareData,
                accessToken: accessToken
            )
            
            // Decrypt new message off main thread
            let decryptedText = decryptMessage(response.message)
            
            await MainActor.run {
                messages.append(response.message)
                if let decrypted = decryptedText {
                    decryptedMessages[response.message.id] = decrypted
                }
                isSending = false
                showingShareProphecy = false
            }
        } catch {
            await MainActor.run {
                self.error = error.localizedDescription
                isSending = false
                showingShareProphecy = false
            }
        }
    }
    
    private func deleteMessage(_ messageId: String) async {
        guard let accessToken = keychain.accessToken else { return }
        
        do {
            // Call the API to delete the message
            let _ = try await api.deleteMessage(conversationId: conversation.id, messageId: messageId, accessToken: accessToken)
            
            // Mark message as deleted in UserDefaults (backup for local filtering)
            markMessageAsDeleted(messageId)
            
            await MainActor.run {
                messages.removeAll { $0.id == messageId }
                decryptedMessages.removeValue(forKey: messageId)
            }
        } catch {
            await MainActor.run {
                self.error = "Failed to delete message: \(error.localizedDescription)"
            }
        }
    }
    
    // MARK: - E2E Encryption
    
    private func encryptForParticipants(_ text: String) -> [String: String] {
        var encrypted: [String: String] = [:]
        
        for (userId, publicKeyBase64) in participantKeys {
            if let ciphertext = encrypt(text, withPublicKey: publicKeyBase64) {
                encrypted[userId] = ciphertext
            }
        }
        
        // Also encrypt for self
        if let myKey = E2EEncryption.shared.getPublicKey() {
            if let selfCiphertext = encrypt(text, withPublicKey: myKey) {
                if let myUserId = AuthManager.shared.currentUser?.id {
                    encrypted[myUserId] = selfCiphertext
                }
            }
        }
        
        return encrypted
    }
    
    private func encrypt(_ text: String, withPublicKey publicKeyBase64: String) -> String? {
        return E2EEncryption.shared.encrypt(text, recipientPublicKey: publicKeyBase64)
    }
    
    private func decryptMessage(_ message: APIClient.DMMessage) -> String? {
        guard let myUserId = AuthManager.shared.currentUser?.id,
              let encryptedContent = message.encryptedContent,
              let myCiphertext = encryptedContent[myUserId] else {
            return nil
        }
        
        return E2EEncryption.shared.decrypt(myCiphertext)
    }
}

struct MessageBubble: View {
    let message: APIClient.DMMessage
    let decryptedText: String?
    let onProphecyShareTap: ((String) -> Void)?
    let onDelete: ((String) -> Void)?
    @State private var showingDeleteAlert = false
    @State private var showCopiedFeedback = false
    
    var body: some View {
        HStack {
            if message.isFromMe { Spacer() }
            
            VStack(alignment: message.isFromMe ? .trailing : .leading, spacing: 4) {
                // Prophecy share card
                if message.type == "prophecy_share", let share = message.prophecyShare {
                    ProphecyShareCard(
                        share: share,
                        isFromMe: message.isFromMe,
                        onTap: message.isFromMe ? nil : { onProphecyShareTap?(message.id) }
                    )
                } else {
                    // Regular message
                    Text(decryptedText ?? "🔒 Encrypted")
                        .font(PSTypography.body)
                        .foregroundColor(message.isFromMe ? PSColors.onPrimary : PSColors.textPrimary)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(message.isFromMe ? PSColors.primary : PSColors.cardBackground)
                        .cornerRadius(18)
                        .overlay(
                            RoundedRectangle(cornerRadius: 18)
                                .stroke(message.isFromMe ? Color.clear : PSColors.cardBorder, lineWidth: 1)
                        )
                }
                
                // Timestamp
                Text(formatTime(message.createdAt))
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
            }
            .contextMenu {
                // Copy option (only for text messages, not prophecy shares)
                if message.type != "prophecy_share", let text = decryptedText {
                    Button(action: {
                        UIPasteboard.general.string = text
                        showCopiedFeedback = true
                        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
                            showCopiedFeedback = false
                        }
                    }) {
                        Label("Copy", systemImage: "doc.on.doc")
                    }
                }
                
                // Delete option (only for own messages)
                if message.isFromMe, let deleteCallback = onDelete {
                    Button(role: .destructive, action: {
                        showingDeleteAlert = true
                    }) {
                        Label("Delete", systemImage: "trash")
                    }
                }
            }
            .alert("Delete Message?", isPresented: $showingDeleteAlert) {
                Button("Cancel", role: .cancel) {}
                Button("Delete", role: .destructive) {
                    onDelete?(message.id)
                }
            } message: {
                Text("This message will be permanently deleted.")
            }
            .overlay(
                Group {
                    if showCopiedFeedback {
                        Text("Copied!")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.onPrimary)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(PSColors.primary)
                            .cornerRadius(8)
                            .transition(.opacity.combined(with: .scale))
                    }
                }
                .animation(.easeInOut(duration: 0.2), value: showCopiedFeedback)
            )
            
            if !message.isFromMe { Spacer() }
        }
    }
    
    private func formatTime(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.timeStyle = .short
        return formatter.string(from: date)
    }
}

struct ProphecyShareCard: View {
    let share: APIClient.DMMessage.ProphecyShareData
    let isFromMe: Bool
    let onTap: (() -> Void)?
    
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                Text(share.icon ?? "🔮")
                    .font(.system(size: 32))
                
                VStack(alignment: .leading, spacing: 2) {
                    Text(share.name)
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.textPrimary)
                        .lineLimit(1)
                    
                    if let desc = share.description {
                        Text(desc)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                            .lineLimit(2)
                    }
                }
            }
            
            HStack {
                Image(systemName: "sparkles")
                    .font(.system(size: 12))
                Text("Shared Prophecy")
                    .font(PSTypography.captionBold)
            }
            .foregroundColor(PSColors.primary)
        }
        .padding(14)
        .frame(maxWidth: 260, alignment: .leading)
        .background(PSColors.cardBackground)
        .cornerRadius(16)
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(PSColors.primary.opacity(0.3), lineWidth: 1)
        )
        .contentShape(Rectangle())
        .onTapGesture {
            onTap?()
        }
        .opacity(onTap != nil ? 1.0 : 1.0)
    }
}

struct ShareProphecyToChatView: View {
    @Environment(\.dismiss) private var dismiss
    let onSelect: (Prophecy) async -> Void
    
    @StateObject private var prophecyManager = ProphecyManager.shared
    @State private var isSending = false
    
    var body: some View {
        NavigationStack {
            List {
                ForEach(prophecyManager.prophecies) { prophecy in
                    Button(action: {
                        guard !isSending else { return }
                        isSending = true
                        dismiss() // Dismiss immediately to prevent multiple clicks
                        Task {
                            await onSelect(prophecy)
                        }
                    }) {
                        HStack(spacing: 12) {
                            Text(prophecy.icon)
                                .font(.system(size: 28))
                            
                            VStack(alignment: .leading, spacing: 2) {
                                Text(prophecy.name)
                                    .font(PSTypography.bodyBold)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                if !prophecy.description.isEmpty {
                                    Text(prophecy.description)
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textSecondary)
                                        .lineLimit(1)
                                }
                            }
                            
                            Spacer()
                            
                            Image(systemName: "paperplane.fill")
                                .foregroundColor(PSColors.primary)
                        }
                        .padding(.vertical, 4)
                    }
                    .listRowBackground(PSColors.background)
                }
            }
            .listStyle(.plain)
            .background(PSColors.background)
            .navigationTitle("Share Prophecy")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
        }
        .task {
            await prophecyManager.fetchProphecies()
        }
    }
}

struct ReportUserSheet: View {
    let userId: String
    let displayName: String
    let onDismiss: () -> Void
    
    @State private var selectedReason: String = "harassment"
    @State private var details: String = ""
    @State private var isSubmitting = false
    @State private var showingSuccess = false
    @State private var errorMessage: String?
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    let reasons = [
        ("harassment", "Harassment"),
        ("spam", "Spam"),
        ("inappropriate", "Inappropriate Content"),
        ("other", "Other"),
    ]
    
    var body: some View {
        NavigationStack {
            Form {
                Section("Reason for Report") {
                    Picker("Reason", selection: $selectedReason) {
                        ForEach(reasons, id: \.0) { reason in
                            Text(reason.1).tag(reason.0)
                        }
                    }
                    .pickerStyle(.menu)
                }
                
                Section("Additional Details (Optional)") {
                    TextEditor(text: $details)
                        .frame(minHeight: 100)
                }
                
                Section {
                    Text("Reports are reviewed by our AI moderation system and may result in warnings or account restrictions for the reported user.")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                }
                
                if let error = errorMessage {
                    Section {
                        Text(error)
                            .foregroundColor(PSColors.error)
                    }
                }
            }
            .navigationTitle("Report \(displayName)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        onDismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
                
                ToolbarItem(placement: .confirmationAction) {
                    Button("Submit") {
                        submitReport()
                    }
                    .disabled(isSubmitting)
                    .foregroundColor(PSColors.primary)
                }
            }
            .alert("Report Submitted", isPresented: $showingSuccess) {
                Button("OK") {
                    onDismiss()
                }
            } message: {
                Text("Thank you for your report. Our team will review it.")
            }
        }
    }
    
    private func submitReport() {
        guard let accessToken = keychain.accessToken else { return }
        
        isSubmitting = true
        errorMessage = nil
        
        Task {
            do {
                let response = try await api.reportUser(
                    userId: userId,
                    reason: selectedReason,
                    details: details.isEmpty ? nil : details,
                    accessToken: accessToken
                )
                
                if response.success == true {
                    showingSuccess = true
                } else {
                    errorMessage = response.error ?? "Failed to submit report"
                }
            } catch {
                errorMessage = error.localizedDescription
            }
            
            isSubmitting = false
        }
    }
}

#Preview {
    NavigationStack {
        ChatView(conversation: APIClient.DMConversation(
            id: "1",
            isGroup: false,
            title: nil,
            participants: [
                APIClient.DMConversation.DMParticipant(
                    id: "2",
                    displayName: "Demo",
                    profileSlug: "demo",
                    profilePictureUrl: nil,
                    isAdmin: false,
                    publicKey: nil
                )
            ],
            lastMessage: nil,
            lastMessageAt: nil,
            unreadCount: 0,
            isMuted: false,
            createdAt: Date()
        ))
    }
}
