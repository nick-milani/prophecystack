import SwiftUI
import MapKit

// Location search using MapKit
class LocationSearchCompleter: NSObject, ObservableObject, MKLocalSearchCompleterDelegate {
    @Published var suggestions: [String] = []
    @Published var searchQuery: String = "" {
        didSet {
            if searchQuery.isEmpty {
                suggestions = []
            } else {
                completer.queryFragment = searchQuery
            }
        }
    }
    
    private let completer = MKLocalSearchCompleter()
    
    override init() {
        super.init()
        completer.delegate = self
        completer.resultTypes = .address
    }
    
    func completerDidUpdateResults(_ completer: MKLocalSearchCompleter) {
        // Filter for city-like results and format nicely
        suggestions = completer.results
            .prefix(8) // Limit to 8 suggestions
            .compactMap { result in
                // Format as "City, State" or just the title if subtitle is empty
                if result.subtitle.isEmpty {
                    return result.title
                } else {
                    // Try to extract just city and state
                    let parts = result.subtitle.components(separatedBy: ", ")
                    if parts.count >= 2 {
                        return "\(result.title), \(parts[0])"
                    }
                    return "\(result.title), \(result.subtitle)"
                }
            }
    }
    
    func completer(_ completer: MKLocalSearchCompleter, didFailWithError error: Error) {
        print("Location search error: \(error.localizedDescription)")
    }
}

struct SmartPromptFlowView: View {
    let template: ProphecyTemplate
    // Optional accept-prophecy context (for accepting shared prophecies)
    let acceptProphecyContext: AcceptProphecyContext?
    
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var appState: AppState
    @StateObject private var templateManager = TemplateManager.shared
    
    @State private var currentStep = 0
    @State private var promptValues: [String: String] = [:]
    @State private var manualEntries: [String: [[String: String]]] = [:] // For data_source manual entry
    @State private var templateDetail: APIClient.TemplateDetail?
    @State private var isLoading = false
    @State private var isCreating = false
    @State private var showingSuccess = false
    @State private var createdProphecyName: String?
    @State private var createdProphecyId: String?
    @State private var error: String?
    @State private var suppressTestNotifications = true // Default: suppress notifications during tests
    @State private var displayMapping: APIClient.DisplayMapping?
    @State private var discoveredFields: [APIClient.DiscoveredField] = []
    @State private var showingOutputStyleMapper = false
    @State private var isTesting = false
    @State private var testResult: APIClient.ExecuteResponse?
    @State private var testError: String?
    @State private var showingTestResults = false
    @State private var showingTestConfirmation = false
    
    // Focus state for text fields - helps with tap responsiveness
    @FocusState private var isTextFieldFocused: Bool
    
    private let api = APIClient.shared
    private let keychain = KeychainHelper.shared
    
    struct AcceptProphecyContext {
        let conversationId: String
        let messageId: String
    }
    
    init(template: ProphecyTemplate, acceptProphecyContext: AcceptProphecyContext? = nil) {
        self.template = template
        self.acceptProphecyContext = acceptProphecyContext
    }
    
    // Use API prompts if available, otherwise fall back to mock
    // Filter out prompts that shouldn't be shown based on showIf conditions
    private var prompts: [PromptData] {
        let allPrompts: [PromptData]
        
        if let detail = templateDetail {
            allPrompts = detail.prompts.map { apiPrompt in
                PromptData(
                    id: apiPrompt.id,
                    type: apiPrompt.type,
                    label: apiPrompt.label,
                    placeholder: apiPrompt.placeholder,
                    required: apiPrompt.required,
                    defaultValue: apiPrompt.defaultValue,
                    options: apiPrompt.options?.map { ($0.value, $0.label) },
                    toneOptions: apiPrompt.toneOptions?.map { ($0.value, $0.label, $0.emoji) },
                    allowExamples: apiPrompt.allowExamples,
                    examplesPlaceholder: apiPrompt.examplesPlaceholder,
                    dataType: apiPrompt.dataType,
                    dataSourceOptions: apiPrompt.dataSourceOptions,
                    showIfPromptId: apiPrompt.showIf?.promptId,
                    showIfContains: apiPrompt.showIf?.contains
                )
            }
        } else {
            // Fallback to mock prompts
            allPrompts = template.prompts.map { mockPrompt in
                PromptData(
                    id: mockPrompt.id,
                    type: mockPrompt.type.rawValue,
                    label: mockPrompt.label,
                    placeholder: mockPrompt.placeholder,
                    required: mockPrompt.required,
                    defaultValue: mockPrompt.defaultValue,
                    options: mockPrompt.options?.map { ($0.value, $0.label) },
                    toneOptions: nil,
                    allowExamples: nil,
                    examplesPlaceholder: nil,
                    dataType: nil,
                    dataSourceOptions: nil,
                    showIfPromptId: nil,
                    showIfContains: nil
                )
            }
        }
        
        // Filter to only show prompts where conditions are met
        return allPrompts.filter { $0.shouldShow(givenValues: promptValues) }
    }
    
    var body: some View {
        NavigationStack {
            ZStack {
                PSColors.background
                    .ignoresSafeArea()
                
                if isLoading {
                    ProgressView()
                        .tint(PSColors.primary)
                } else if isTesting {
                    VStack(spacing: 16) {
                        ProgressView()
                            .tint(PSColors.primary)
                            .scaleEffect(1.2)
                        Text("Testing prophecy...")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                        Text("Running a test to verify everything works")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textTertiary)
                    }
                } else if showingTestConfirmation {
                    // Show test results and confirmation
                    testResultsView
                } else if showingSuccess {
                    SuccessView(
                        templateName: createdProphecyName ?? template.name,
                        templateDescription: template.description,
                        prophecyId: createdProphecyId,
                        onDone: {
                            // Refresh prophecies before navigating
                            Task {
                                await ProphecyManager.shared.fetchProphecies()
                                await MainActor.run {
                                    appState.selectedTab = .home
                                    dismiss()
                                }
                            }
                        }
                    )
                } else {
                    VStack {
                        // Progress Indicator
                        progressIndicator
                        
                        Spacer()
                        
                        // Current Prompt Card
                        if currentStep < prompts.count {
                            promptCard(for: prompts[currentStep])
                                .transition(.asymmetric(
                                    insertion: .move(edge: .trailing).combined(with: .opacity),
                                    removal: .move(edge: .leading).combined(with: .opacity)
                                ))
                                .id(currentStep) // Force view recreation for animation
                        } else if prompts.isEmpty && !isLoading {
                            // No prompts available - show error with retry
                            VStack(spacing: 16) {
                                Image(systemName: "exclamationmark.triangle.fill")
                                    .font(.system(size: 48))
                                    .foregroundColor(PSColors.error)
                                
                                if let error = error {
                                    Text(error)
                                        .font(PSTypography.body)
                                        .foregroundColor(PSColors.error)
                                        .multilineTextAlignment(.center)
                                        .padding(.horizontal)
                                } else {
                                    Text("Failed to load template")
                                        .font(PSTypography.body)
                                        .foregroundColor(PSColors.error)
                                        .multilineTextAlignment(.center)
                                        .padding(.horizontal)
                                }
                                
                                Button(action: {
                                    Task {
                                        await loadTemplateDetail()
                                    }
                                }) {
                                    Text("Retry")
                                        .font(PSTypography.button)
                                        .foregroundColor(PSColors.onPrimary)
                                        .padding(.horizontal, 24)
                                        .padding(.vertical, 12)
                                        .background(PSColors.primary)
                                        .cornerRadius(12)
                                }
                            }
                            .padding()
                        }
                        
                        if let error = error, !prompts.isEmpty {
                            Text(error)
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.error)
                                .padding()
                        }
                        
                        Spacer()
                    }
                    .padding()
                    .contentShape(Rectangle()) // Make entire area tappable
                    .onTapGesture {
                        // Dismiss keyboard when tapping outside text fields
                        isTextFieldFocused = false
                    }
                }
            }
            .navigationTitle(showingSuccess ? "" : "Set Up \(template.name)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if !showingSuccess {
                    ToolbarItem(placement: .navigationBarLeading) {
                        Button("Cancel") {
                            dismiss()
                        }
                        .foregroundColor(PSColors.textSecondary)
                    }
                }
            }
            .toolbarBackground(PSColors.background, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
        }
        .sheet(isPresented: $showingOutputStyleMapper) {
            NavigationView {
                Group {
                    if let mapping = displayMapping {
                        SimpleMappingEditor(
                            mapping: Binding(
                                get: { mapping },
                                set: { displayMapping = $0 }
                            ),
                            fields: discoveredFields
                        )
                    } else {
                        VStack(spacing: 16) {
                            ProgressView()
                            Text("Loading fields...")
                                .font(.subheadline)
                                .foregroundColor(.secondary)
                        }
                        .padding()
                    }
                }
                .navigationTitle("Configure Output")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .navigationBarTrailing) {
                        Button("Done") {
                            showingOutputStyleMapper = false
                        }
                        .fontWeight(.semibold)
                    }
                }
            }
        }
        .task {
            await loadTemplateDetail()
        }
    }
    
    // MARK: - Load Template Detail
    
    private func loadTemplateDetail() async {
        isLoading = true
        error = nil
        
        // Try to get real template from API with timeout protection
        let detail = await withTimeout(seconds: 10) {
            await templateManager.getTemplateDetail(id: template.id)
        }
        
        await MainActor.run {
            if let detail = detail {
                templateDetail = detail
                // Pre-fill default values
                for prompt in detail.prompts {
                    if let defaultValue = prompt.defaultValue {
                        promptValues[prompt.id] = defaultValue
                    }
                }
            } else {
                // Template detail failed to load - use fallback
                print("[SmartPromptFlowView] Failed to load template detail for \(template.id), using fallback")
                
                // Use mock defaults if available
                for prompt in template.prompts {
                    if let defaultValue = prompt.defaultValue {
                        promptValues[prompt.id] = defaultValue
                    }
                }
                
                // If we have no prompts at all, show error
                if template.prompts.isEmpty {
                    error = "Failed to load template details. Please check your connection and try again."
                }
            }
            isLoading = false
        }
    }
    
    /// Helper to add timeout to async operations
    private func withTimeout<T>(seconds: TimeInterval, operation: @escaping () async -> T?) async -> T? {
        return await withTaskGroup(of: (T?, Bool).self) { group in
            // Add the actual operation (marked as operation = true)
            group.addTask {
                let result = await operation()
                return (result, true) // true = from operation
            }
            
            // Add timeout task (marked as operation = false)
            group.addTask {
                try? await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
                return (nil as T?, false) // false = from timeout
            }
            
            // Get the first result
            guard let (result, isFromOperation) = await group.next() else {
                group.cancelAll()
                return nil
            }
            
            // Cancel remaining tasks
            group.cancelAll()
            
            // If result came from operation, return it (even if nil)
            // If result came from timeout, return nil
            return isFromOperation ? result : nil
        }
    }
    
    // MARK: - Progress Indicator
    
    private var progressIndicator: some View {
        HStack(spacing: 8) {
            ForEach(0..<prompts.count, id: \.self) { index in
                Capsule()
                    .fill(index <= currentStep ? PSColors.primary : PSColors.cardBorder)
                    .frame(height: 4)
            }
        }
        .padding(.top)
    }
    
    // MARK: - Prompt Card
    
    private func promptCard(for prompt: PromptData) -> some View {
        SmartPromptCard(
            icon: iconForPromptType(prompt.type),
            title: prompt.label,
            content: {
                VStack(spacing: 16) {
                    promptContent(for: prompt)
                    
                    // Show output style picker and test notification settings on last step
                    if currentStep >= prompts.count - 1 {
                        VStack(spacing: 8) {
                            Divider()
                                .background(PSColors.cardBorder)
                            
                            // Output Style Selection
                            Button(action: {
                                showingOutputStyleMapper = true
                            }) {
                                HStack(spacing: 12) {
                                    ZStack {
                                        Circle()
                                            .fill(PSColors.cardBackground)
                                            .frame(width: 40, height: 40)

                                        Image(systemName: (OutputStyle(rawValue: displayMapping?.style ?? "text") ?? .text).icon)
                                            .font(.system(size: 18))
                                            .foregroundColor(PSColors.primary)
                                    }

                                    VStack(alignment: .leading, spacing: 2) {
                                        Text("Output Style")
                                            .font(PSTypography.caption)
                                            .foregroundColor(PSColors.textPrimary)
                                        Text((OutputStyle(rawValue: displayMapping?.style ?? "text") ?? .text).displayName)
                                            .font(.system(size: 11))
                                            .foregroundColor(PSColors.textSecondary)
                                    }

                                    Spacer()

                                    Image(systemName: "chevron.right")
                                        .font(.system(size: 12))
                                        .foregroundColor(PSColors.textTertiary)
                                }
                                .padding(.vertical, 8)
                            }
                            .buttonStyle(.plain)
                            
                            Divider()
                                .background(PSColors.cardBorder)
                            
                            // Test Notification Settings
                            HStack(spacing: 12) {
                                Image(systemName: suppressTestNotifications ? "bell.slash.fill" : "bell.fill")
                                    .foregroundColor(suppressTestNotifications ? PSColors.textSecondary : PSColors.accent)
                                    .font(.system(size: 16))
                                
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(suppressTestNotifications ? "Notifications muted" : "Notifications allowed")
                                        .font(PSTypography.caption)
                                        .foregroundColor(PSColors.textPrimary)
                                    Text(suppressTestNotifications ? "Emails, SMS won't be sent during tests" : "Notifications will be sent during tests")
                                        .font(.system(size: 11))
                                        .foregroundColor(PSColors.textSecondary)
                                }
                                
                                Spacer()
                                
                                Toggle("", isOn: $suppressTestNotifications)
                                    .tint(suppressTestNotifications ? PSColors.primary : PSColors.accent)
                                    .labelsHidden()
                            }
                            .padding(.top, 8)
                        }
                    }
                }
            },
            primaryAction: (
                currentStep < prompts.count - 1 ? "Continue" : (isCreating ? "Creating..." : "Create Prophecy ✨"),
                {
                    if currentStep < prompts.count - 1 {
                        withAnimation(.spring(response: 0.3)) {
                            currentStep += 1
                        }
                    } else {
                        Task {
                            await createProphecy()
                        }
                    }
                }
            ),
            isLoading: isCreating,
            secondaryAction: currentStep > 0 ? ("Back", {
                withAnimation(.spring(response: 0.3)) {
                    currentStep -= 1
                }
            }) : nil
        )
    }
    
    @ViewBuilder
    private func promptContent(for prompt: PromptData) -> some View {
        switch prompt.type {
        case "email":
            PSEmailField(
                placeholder: prompt.placeholder ?? "Email address",
                text: binding(for: prompt.id)
            )
            
        case "phone":
            PSPhoneField(
                placeholder: prompt.placeholder ?? "Phone number",
                text: binding(for: prompt.id)
            )
            
        case "text":
            PSTextField(
                placeholder: prompt.placeholder ?? "",
                text: binding(for: prompt.id)
            )
            
        case "select", "schedule", "time", "frequency", "count":
            if let options = prompt.options, !options.isEmpty {
                VStack(spacing: 12) {
                    // Show options as radio buttons
                    ForEach(options, id: \.0) { value, label in
                        Button(action: { promptValues[prompt.id] = value }) {
                            HStack {
                                Image(systemName: promptValues[prompt.id] == value ? "circle.fill" : "circle")
                                    .foregroundColor(promptValues[prompt.id] == value ? PSColors.primary : PSColors.textSecondary)
                                    .font(.system(size: 18))
                                
                                Text(label)
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                                
                                Spacer()
                            }
                            .padding(.vertical, 8)
                        }
                    }
                    
                    // Manual entry option - check if current value is not in options (manual entry)
                    let isManualEntry = promptValues[prompt.id].map { value in
                        !options.contains { $0.0 == value }
                    } ?? false
                    
                    Divider()
                        .padding(.vertical, 4)
                    
                    // Manual entry field
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Image(systemName: isManualEntry ? "pencil.circle.fill" : "pencil.circle")
                                .foregroundColor(isManualEntry ? PSColors.primary : PSColors.textSecondary)
                                .font(.system(size: 18))
                            
                            Text("Custom")
                                .font(PSTypography.bodyBold)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Spacer()
                        }
                        .padding(.vertical, 4)
                        
                        PSTextField(
                            placeholder: prompt.placeholder ?? "Enter custom \(prompt.label.lowercased())",
                            text: binding(for: prompt.id)
                        )
                        .onChange(of: promptValues[prompt.id] ?? "") { _, newValue in
                            // If user types in manual field, it automatically becomes manual entry
                        }
                    }
                }
            } else {
                // No options - just show text field
                PSTextField(
                    placeholder: prompt.placeholder ?? "Enter \(prompt.label.lowercased())",
                    text: binding(for: prompt.id)
                )
            }
            
        // Note: "time", "schedule", "frequency", "count" are handled in the "select" case above if they have options
        // If they don't have options, they fall through to default (text field) or need specific handling
            
        case "date":
            DatePickerField(
                selectedDate: dateBinding(for: prompt.id, default: prompt.defaultValue),
                label: prompt.placeholder ?? "Select date"
            )
            
        case "datetime":
            DateTimePickerField(
                selectedDateTime: dateTimeBinding(for: prompt.id, default: prompt.defaultValue),
                label: prompt.placeholder ?? "Select date and time"
            )
            
        case "city", "location":
            CityLocationField(
                text: binding(for: prompt.id),
                placeholder: prompt.placeholder ?? "Enter city name"
            )
            
        case "address":
            AddressField(
                text: binding(for: prompt.id),
                placeholder: prompt.placeholder ?? "Enter address"
            )
            
        case "number", "currency", "price":
            NumberField(
                text: binding(for: prompt.id),
                placeholder: prompt.placeholder ?? "Enter amount",
                isCurrency: prompt.type == "currency" || prompt.type == "price"
            )
            
        case "delivery_channels":
            DeliveryChannelSelector(
                selectedChannels: deliveryChannelsBinding(for: prompt.id, default: prompt.defaultValue)
            )
            
        case "ai_tone":
            AIToneCustomizer(
                selectedTone: binding(for: prompt.id),
                examples: binding(for: "\(prompt.id)_examples"),
                toneOptions: prompt.toneOptions,
                allowExamples: prompt.allowExamples,
                examplesPlaceholder: prompt.examplesPlaceholder
            )
            
        case "data_source":
            DataSourceSelector(
                label: prompt.label,
                dataType: prompt.dataType ?? "data",
                options: prompt.dataSourceOptions ?? [],
                selectedSourceId: bindingWithDefault(for: prompt.id, default: prompt.defaultValue),
                manualEntries: manualEntriesBinding(for: prompt.id)
            )
            
        default:
            PSTextField(
                placeholder: prompt.placeholder ?? "",
                text: binding(for: prompt.id)
            )
        }
    }
    
    private func binding(for promptId: String) -> Binding<String> {
        Binding(
            get: { promptValues[promptId] ?? "" },
            set: { promptValues[promptId] = $0 }
        )
    }
    
    private func bindingWithDefault(for promptId: String, default defaultValue: String?) -> Binding<String> {
        // Initialize with default if not already set
        if promptValues[promptId] == nil, let defaultValue = defaultValue {
            DispatchQueue.main.async {
                promptValues[promptId] = defaultValue
            }
        }
        
        return Binding(
            get: { promptValues[promptId] ?? defaultValue ?? "" },
            set: { promptValues[promptId] = $0 }
        )
    }
    
    private func deliveryChannelsBinding(for promptId: String, default defaultValue: String?) -> Binding<Set<String>> {
        Binding(
            get: {
                let value = promptValues[promptId] ?? defaultValue ?? ""
                let channels = value.split(separator: ",").map(String.init)
                return Set(channels)
            },
            set: { newChannels in
                promptValues[promptId] = newChannels.sorted().joined(separator: ",")
            }
        )
    }
    
    private func manualEntriesBinding(for promptId: String) -> Binding<[[String: String]]> {
        Binding(
            get: { manualEntries[promptId] ?? [] },
            set: { manualEntries[promptId] = $0 }
        )
    }
    
    private func timeBinding(for promptId: String, default defaultValue: String?) -> Binding<Date> {
        Binding(
            get: {
                let timeString = promptValues[promptId] ?? defaultValue ?? "08:00"
                return parseTimeString(timeString) ?? Calendar.current.date(bySettingHour: 8, minute: 0, second: 0, of: Date())!
            },
            set: { date in
                let formatter = DateFormatter()
                formatter.dateFormat = "HH:mm"
                promptValues[promptId] = formatter.string(from: date)
            }
        )
    }
    
    private func dateBinding(for promptId: String, default defaultValue: String?) -> Binding<Date> {
        Binding(
            get: {
                let dateString = promptValues[promptId] ?? defaultValue ?? ""
                return parseDateString(dateString) ?? Date()
            },
            set: { date in
                let formatter = DateFormatter()
                formatter.dateFormat = "yyyy-MM-dd"
                promptValues[promptId] = formatter.string(from: date)
            }
        )
    }
    
    private func dateTimeBinding(for promptId: String, default defaultValue: String?) -> Binding<Date> {
        Binding(
            get: {
                let dateString = promptValues[promptId] ?? defaultValue ?? ""
                return parseDateTimeString(dateString) ?? Date()
            },
            set: { date in
                let formatter = ISO8601DateFormatter()
                promptValues[promptId] = formatter.string(from: date)
            }
        )
    }
    
    private func parseTimeString(_ time: String) -> Date? {
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm"
        if let date = formatter.date(from: time) {
            let calendar = Calendar.current
            let components = calendar.dateComponents([.hour, .minute], from: date)
            return calendar.date(bySettingHour: components.hour ?? 8, minute: components.minute ?? 0, second: 0, of: Date())
        }
        return nil
    }
    
    private func parseDateString(_ dateStr: String) -> Date? {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.date(from: dateStr)
    }
    
    private func parseDateTimeString(_ dateStr: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        return formatter.date(from: dateStr)
    }
    
    private func iconForPromptType(_ type: String) -> String {
        switch type {
        case "email": return "envelope.fill"
        case "phone": return "phone.fill"
        case "schedule", "select", "time": return "clock.fill"
        case "date": return "calendar"
        case "datetime": return "calendar.badge.clock"
        case "city", "location": return "location.fill"
        case "address": return "mappin.and.ellipse"
        case "number", "currency", "price": return "number"
        case "text": return "text.cursor"
        case "delivery_channels": return "bell.badge.fill"
        case "ai_tone": return "wand.and.stars"
        case "data_source": return "tray.and.arrow.down.fill"
        default: return "questionmark.circle.fill"
        }
    }
    
    // MARK: - Create Prophecy
    
    private func createProphecy() async {
        isCreating = true
        error = nil
        
        // Merge manual entries into promptValues as JSON strings
        var allValues = promptValues
        for (promptId, entries) in manualEntries {
            if !entries.isEmpty {
                // Serialize manual entries to JSON string
                if let data = try? JSONEncoder().encode(entries),
                   let jsonString = String(data: data, encoding: .utf8) {
                    allValues["\(promptId)_data"] = jsonString
                }
            }
        }
        
        // If accepting a shared prophecy, use acceptProphecy endpoint
        if let context = acceptProphecyContext {
            guard let accessToken = KeychainHelper.shared.accessToken else {
                await MainActor.run {
                    error = "Not authenticated"
                    isCreating = false
                }
                return
            }
            
            do {
                let response = try await api.acceptProphecy(
                    conversationId: context.conversationId,
                    messageId: context.messageId,
                    values: allValues,
                    accessToken: accessToken
                )
                
                // Refresh prophecies list after accepting
                await ProphecyManager.shared.fetchProphecies()
                
                await MainActor.run {
                    createdProphecyName = response.name
                    createdProphecyId = response.id
                    isCreating = false
                }
                
                // Load schema after accepting
                await loadOutputSchema()
                
                // Test the prophecy before showing success
                await testCreatedProphecy(prophecyId: response.id)
            } catch let acceptError {
                await MainActor.run {
                    self.error = acceptError.localizedDescription
                    isCreating = false
                }
            }
        } else {
            // Normal template creation flow
            let result = await templateManager.createProphecyFromTemplate(
                templateId: template.id,
                values: allValues,
                suppressTestNotifications: suppressTestNotifications,
                outputStyle: displayMapping?.style ?? "text"
            )
            
            isCreating = false
            
            switch result {
            case .success(let response):
                // Test the prophecy after creation
                createdProphecyName = response.name
                createdProphecyId = response.id
                
                // Load schema after creation
                await loadOutputSchema()
                
                // Test the prophecy before showing success
                await testCreatedProphecy(prophecyId: response.id)
                
                // Refresh prophecies list after creating
                await ProphecyManager.shared.fetchProphecies()
            case .failure(let err):
                await MainActor.run {
                    error = err.localizedDescription
                }
            }
        }
    }
    
    // MARK: - Load Output Schema
    
    private func loadOutputSchema() async {
        guard let prophecyId = createdProphecyId else { return }
        
        do {
            guard let accessToken = keychain.accessToken else {
                return
            }
            
            // Fetch latest run to get fields and display mapping
            let runs = try await api.getProphecyRuns(prophecyId: prophecyId, accessToken: accessToken, limit: 1)
            
            await MainActor.run {
                if let latestRun = runs.first {
                    // Use fields and display from the run
                    discoveredFields = latestRun.fields ?? []
                    displayMapping = latestRun.display ?? APIClient.DisplayMapping(style: "text")
                } else {
                    // No runs yet - create empty mapping
                    discoveredFields = []
                    displayMapping = APIClient.DisplayMapping(style: "text")
                }
            }
        } catch {
            print("[SmartPromptFlow] Failed to load output schema: \(error)")
        }
    }
    
    // MARK: - Test Results View
    
    private var testResultsView: some View {
        VStack(spacing: 20) {
            Spacer()
            
            // Test Result Icon
            ZStack {
                Circle()
                    .fill((testResult?.status == "success" || testResult?.status == "partial" ? PSColors.success : PSColors.error).opacity(0.15))
                    .frame(width: 100, height: 100)
                
                Image(systemName: testResult?.status == "success" || testResult?.status == "partial" ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
                    .font(.system(size: 50))
                    .foregroundColor(testResult?.status == "success" || testResult?.status == "partial" ? PSColors.success : PSColors.error)
            }
            
            // Test Status
            VStack(spacing: 8) {
                        Text(testResult?.status == "success" || testResult?.status == "partial" ? "Test Passed & Deployed!" : "Test Failed")
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.textPrimary)
                
                if let error = testError ?? testResult?.error, !error.isEmpty {
                    Text(error)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.error)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal)
                } else if testResult?.status == "success" || testResult?.status == "partial" {
                    Text("The prophecy ran successfully and has been deployed! You can proceed or make changes.")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal)
                } else {
                    Text("The test failed. You can go back to fix issues or proceed anyway.")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal)
                }
            }
            
            Spacer()
            
            // Action Buttons
            VStack(spacing: 12) {
                Button(action: {
                    // User wants to go back and change something
                    withAnimation(.spring(response: 0.4)) {
                        showingTestConfirmation = false
                        showingTestResults = false
                        // Go back to last step
                        currentStep = max(0, prompts.count - 1)
                    }
                }) {
                    Text("Go Back & Change")
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(PSColors.cardBackground)
                        .cornerRadius(12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(PSColors.cardBorder, lineWidth: 1)
                        )
                }
                
                Button(action: {
                    // User is happy - proceed to success
                    withAnimation(.spring(response: 0.4)) {
                        showingTestConfirmation = false
                        showingTestResults = false
                        showingSuccess = true
                    }
                }) {
                    Text("Looks Good!")
                        .font(PSTypography.bodyBold)
                        .foregroundColor(PSColors.onPrimary)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 14)
                        .background(PSColors.primary)
                        .cornerRadius(12)
                }
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
        }
        .padding()
    }
    
    // MARK: - Test and Deploy Prophecy
    
    private func testCreatedProphecy(prophecyId: String) async {
        isTesting = true
        testResult = nil
        testError = nil
        
        do {
            guard let accessToken = keychain.accessToken else {
                throw NSError(domain: "AuthError", code: 401, userInfo: [NSLocalizedDescriptionKey: "Not authenticated"])
            }
            
            // Test and deploy the prophecy
            let result = try await api.testAndDeployProphecy(prophecyId: prophecyId, accessToken: accessToken)
            
            await MainActor.run {
                isTesting = false
                
                // Check if test passed and deployment succeeded
                if result.testPassed == true && result.success == true {
                    // Test passed and deployed - create a mock ExecuteResponse for display
                    testResult = APIClient.ExecuteResponse(
                        success: true,
                        runId: result.testRunId,
                        status: "success",
                        totalDurationMs: nil,
                        error: nil,
                        stepResults: result.stepResults?.map { stepResult in
                            APIClient.ExecuteResponse.StepResult(
                                stepId: stepResult.stepId,
                                stepName: stepResult.stepName,
                                status: stepResult.status,
                                durationMs: stepResult.durationMs,
                                error: stepResult.error
                            )
                        }
                    )
                    showingTestResults = true
                    showingTestConfirmation = true
                } else {
                    // Test failed - show error but still allow user to proceed or go back
                    testError = result.error ?? result.message ?? "Test execution failed"
                    showingTestResults = true
                    showingTestConfirmation = true
                }
            }
        } catch {
            await MainActor.run {
                testError = error.localizedDescription
                isTesting = false
                // Still show confirmation so user can decide what to do
                showingTestResults = true
                showingTestConfirmation = true
            }
        }
    }
}

// MARK: - Prompt Data

struct PromptData {
    let id: String
    let type: String
    let label: String
    let placeholder: String?
    let required: Bool
    let defaultValue: String?
    let options: [(String, String)]? // (value, label)
    // AI Tone fields
    let toneOptions: [(String, String, String)]? // (value, label, emoji)
    let allowExamples: Bool?
    let examplesPlaceholder: String?
    // Data source fields
    let dataType: String?
    let dataSourceOptions: [APIClient.GeneratedPrompt.DataSourceOption]?
    // Conditional display
    let showIfPromptId: String?
    let showIfContains: String?
    
    init(
        id: String,
        type: String,
        label: String,
        placeholder: String? = nil,
        required: Bool,
        defaultValue: String? = nil,
        options: [(String, String)]? = nil,
        toneOptions: [(String, String, String)]? = nil,
        allowExamples: Bool? = nil,
        examplesPlaceholder: String? = nil,
        dataType: String? = nil,
        dataSourceOptions: [APIClient.GeneratedPrompt.DataSourceOption]? = nil,
        showIfPromptId: String? = nil,
        showIfContains: String? = nil
    ) {
        self.id = id
        self.type = type
        self.label = label
        self.placeholder = placeholder
        self.required = required
        self.defaultValue = defaultValue
        self.options = options
        self.toneOptions = toneOptions
        self.allowExamples = allowExamples
        self.examplesPlaceholder = examplesPlaceholder
        self.dataType = dataType
        self.dataSourceOptions = dataSourceOptions
        self.showIfPromptId = showIfPromptId
        self.showIfContains = showIfContains
    }
    
    /// Check if this prompt should be shown based on current values
    func shouldShow(givenValues values: [String: String]) -> Bool {
        guard let promptId = showIfPromptId, let contains = showIfContains else {
            return true // No condition, always show
        }
        let currentValue = values[promptId] ?? ""
        return currentValue.lowercased().contains(contains.lowercased())
    }
}

// MARK: - Smart Prompt Card

struct SmartPromptCard<Content: View>: View {
    let icon: String
    let title: String
    @ViewBuilder let content: () -> Content
    let primaryAction: (String, () -> Void)
    var isLoading: Bool = false
    let secondaryAction: (String, () -> Void)?
    
    var body: some View {
        VStack(alignment: .leading, spacing: 20) {
            // Header
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 24))
                    .foregroundColor(PSColors.primary)
                
                Text(title)
                    .font(PSTypography.title3)
                    .foregroundColor(PSColors.textPrimary)
            }
            
            // Content
            content()
            
            // Actions
            HStack(spacing: 12) {
                Button(action: primaryAction.1) {
                    HStack {
                        if isLoading {
                            ProgressView()
                                .tint(PSColors.background)
                        } else {
                            Text(primaryAction.0)
                        }
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(PSColors.primary)
                    .cornerRadius(12)
                }
                .disabled(isLoading)
                
                if let secondary = secondaryAction {
                    Button(action: secondary.1) {
                        Text(secondary.0)
                            .font(PSTypography.button)
                            .foregroundColor(PSColors.textSecondary)
                            .padding(.vertical, 14)
                            .padding(.horizontal, 20)
                    }
                }
            }
        }
        .padding(24)
        .background(PSColors.cardBackground)
        .cornerRadius(20)
        .overlay(
            RoundedRectangle(cornerRadius: 20)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
    }
}

// MARK: - Success View

struct SuccessView: View {
    let templateName: String
    let templateDescription: String
    let prophecyId: String?
    let onDone: () -> Void
    
    @State private var showConfetti = false
    @State private var isCreatingShare = false
    @State private var shareUrl: URL?
    @State private var showShareSheet = false
    @State private var shareError: String?
    
    private let api = APIClient.shared
    
    var body: some View {
        VStack(spacing: 24) {
            Spacer()
            
            // Confetti placeholder
            ZStack {
                if showConfetti {
                    ConfettiView()
                }
                
                VStack(spacing: 16) {
                    Text("🔮")
                        .font(.system(size: 80))
                        .scaleEffect(showConfetti ? 1.0 : 0.5)
                        .animation(.spring(response: 0.5, dampingFraction: 0.6), value: showConfetti)
                    
                    Text("Prophecy Active!")
                        .font(PSTypography.largeTitle)
                        .foregroundColor(PSColors.textPrimary)
                        .opacity(showConfetti ? 1 : 0)
                        .animation(.easeIn.delay(0.2), value: showConfetti)
                }
            }
            
            // Summary
            VStack(spacing: 8) {
                Text(templateName)
                    .font(PSTypography.title2)
                    .foregroundColor(PSColors.textPrimary)
                
                Text(templateDescription)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal)
            .opacity(showConfetti ? 1 : 0)
            .animation(.easeIn.delay(0.3), value: showConfetti)
            
            Spacer()
            
            // Actions - Share and Return Home buttons
            VStack(spacing: 12) {
                // Share Button
                Button(action: {
                    createAndShare()
                }) {
                    HStack(spacing: 8) {
                        if isCreatingShare {
                            ProgressView()
                                .progressViewStyle(CircularProgressViewStyle(tint: PSColors.onPrimary))
                                .scaleEffect(0.8)
                        } else {
                            Image(systemName: "square.and.arrow.up")
                                .font(.system(size: 16, weight: .semibold))
                        }
                        Text("Share")
                            .font(PSTypography.headline)
                    }
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.primary)
                    .cornerRadius(12)
                }
                .disabled(isCreatingShare || prophecyId == nil)
                
                // Return Home Button
                Button(action: {
                    onDone()
                }) {
                    HStack(spacing: 8) {
                        Image(systemName: "house.fill")
                            .font(.system(size: 16, weight: .semibold))
                        Text("Return Home")
                            .font(PSTypography.headline)
                    }
                    .foregroundColor(PSColors.textPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(PSColors.surface)
                    .cornerRadius(12)
                }
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 32)
            .opacity(showConfetti ? 1 : 0)
            .animation(.easeIn.delay(0.4), value: showConfetti)
        }
        .onAppear {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.1) {
                showConfetti = true
            }
        }
        .sheet(isPresented: $showShareSheet) {
            if let url = shareUrl {
                ShareSheet(
                    items: [
                        ShareableContent(
                            url: url,
                            title: "🔮 \(templateName)",
                            message: "I just set up \"\(templateName)\" on ProphecyStack! Tap to set up your own version 🔮"
                        )
                    ]
                )
            }
        }
    }
    
    private func createAndShare() {
        guard let id = prophecyId else { return }
        
        isCreatingShare = true
        shareError = nil
        
        guard let accessToken = KeychainHelper.shared.accessToken else {
            shareError = "Not authenticated"
            return
        }
        
        Task {
            do {
                let response = try await api.createShare(prophecyId: id, accessToken: accessToken)
                
                await MainActor.run {
                    if let url = URL(string: response.shareUrl) {
                        self.shareUrl = url
                        self.showShareSheet = true
                    }
                    isCreatingShare = false
                }
            } catch {
                await MainActor.run {
                    shareError = "Couldn't create share link"
                    isCreatingShare = false
                }
            }
        }
    }
}

// MARK: - Share Sheet

struct ShareableContent: Identifiable {
    let id = UUID()
    let url: URL
    let title: String
    let message: String
}

// MARK: - Share Run Helper

struct ShareRunHelper {
    /// Formats a run's content for sharing
    static func formatRunForShare(_ run: ProphecyRun, prophecyName: String) -> String {
        var shareText = "\(prophecyName)\n\n"
        
        // Add headline if available
        if let headline = run.headline, headline != "Run completed", !headline.isEmpty {
            shareText += "\(headline)\n\n"
        }
        
        // Add preview or full content
        if let fullContent = run.fullContent, !fullContent.isEmpty {
            shareText += fullContent
        } else if let preview = run.preview, !preview.isEmpty {
            shareText += preview
        }
        
        // Add items if available
        if let items = run.items, !items.isEmpty {
            shareText += "\n\n"
            for item in items {
                var itemText = "• \(item.label)"
                if let sublabel = item.sublabel {
                    itemText += " - \(sublabel)"
                }
                shareText += itemText + "\n"
            }
        }
        
        // Add link to ProphecyStack
        shareText += "\n\n✨ Generated with ProphecyStack\n→ prophecystack.ai"
        
        return shareText
    }
    
    /// Creates activity items for sharing a run
    /// Note: This should be called from the main thread for image rendering
    static func createActivityItems(for run: ProphecyRun, prophecyName: String, prophecyIcon: String = "🔮", outputStyle: OutputStyle = .text) -> [Any] {
        var items: [Any] = []
        
        // Generate shareable card image
        let cardView = ShareableRunCardView(run: run, prophecyName: prophecyName, prophecyIcon: prophecyIcon, outputStyle: outputStyle)
        if let cardImage = cardView.renderToImage() {
            items.append(cardImage)
        }
        
        // Add text content
        let shareText = formatRunForShare(run, prophecyName: prophecyName)
        items.append(shareText)
        
        // Add images if available (these will be downloaded and shared)
        if let imageUrls = run.images, !imageUrls.isEmpty {
            // Note: We'll share the URLs, and iOS will handle downloading/previewing
            // For actual image sharing, we'd need to download them first, but URL sharing works for most cases
            items.append(contentsOf: imageUrls.compactMap { URL(string: $0) })
        }
        
        return items
    }
}

// MARK: - Run Share Sheet

struct RunShareSheet: UIViewControllerRepresentable {
    let run: ProphecyRun
    let prophecyName: String
    let prophecyIcon: String
    let cardImage: UIImage? // Pre-generated image to avoid blocking
    let outputStyle: OutputStyle
    let selectedCarouselIndex: Int
    
    init(run: ProphecyRun, prophecyName: String, prophecyIcon: String = "🔮", cardImage: UIImage? = nil, outputStyle: OutputStyle = .text, selectedCarouselIndex: Int = 0) {
        self.run = run
        self.prophecyName = prophecyName
        self.prophecyIcon = prophecyIcon
        self.cardImage = cardImage
        self.outputStyle = outputStyle
        self.selectedCarouselIndex = selectedCarouselIndex
    }
    
    func makeUIViewController(context: Context) -> UIActivityViewController {
        var items: [Any] = []
        
        // Use pre-generated image if available, otherwise generate synchronously (fallback)
        if let cardImage = cardImage {
            items.append(cardImage)
        } else {
            // Fallback: generate synchronously if not pre-generated (shouldn't happen in normal flow)
            let cardView = ShareableRunCardView(run: run, prophecyName: prophecyName, prophecyIcon: prophecyIcon, outputStyle: outputStyle, selectedCarouselIndex: selectedCarouselIndex)
            if let generatedImage = cardView.renderToImage() {
                items.append(generatedImage)
            }
        }
        
        // Add text content
        let shareText = ShareRunHelper.formatRunForShare(run, prophecyName: prophecyName)
        items.append(shareText)
        
        // Add images if available
        if let imageUrls = run.images, !imageUrls.isEmpty {
            items.append(contentsOf: imageUrls.compactMap { URL(string: $0) })
        }
        
        let activityItems = items
        
        let controller = UIActivityViewController(
            activityItems: activityItems,
            applicationActivities: nil
        )
        
        // Exclude some activities that don't make sense
        controller.excludedActivityTypes = [
            .addToReadingList,
            .assignToContact,
            .openInIBooks,
            .print,
        ]
        
        return controller
    }
    
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

struct ShareSheet: UIViewControllerRepresentable {
    let items: [ShareableContent]
    
    func makeUIViewController(context: Context) -> UIActivityViewController {
        guard let item = items.first else {
            return UIActivityViewController(activityItems: [], applicationActivities: nil)
        }
        
        // Create share text with the prophecy info and link
        let shareText = "\(item.message)\n\n\(item.url.absoluteString)"
        
        let activityItems: [Any] = [shareText, item.url]
        
        let controller = UIActivityViewController(
            activityItems: activityItems,
            applicationActivities: nil
        )
        
        // Exclude some activities that don't make sense
        controller.excludedActivityTypes = [
            .addToReadingList,
            .assignToContact,
            .openInIBooks,
            .print,
        ]
        
        return controller
    }
    
    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}

// MARK: - Confetti View

struct ConfettiView: View {
    @State private var particles: [ConfettiParticle] = []
    
    var body: some View {
        GeometryReader { geometry in
            ZStack {
                ForEach(particles) { particle in
                    Circle()
                        .fill(particle.color)
                        .frame(width: particle.size, height: particle.size)
                        .position(particle.position)
                        .opacity(particle.opacity)
                }
            }
            .onAppear {
                createParticles(in: geometry.size)
            }
        }
    }
    
    private func createParticles(in size: CGSize) {
        let colors: [Color] = [PSColors.primary, PSColors.accent, PSColors.info, .yellow, .orange]
        
        for i in 0..<30 {
            let particle = ConfettiParticle(
                id: i,
                position: CGPoint(x: size.width / 2, y: size.height / 2),
                color: colors.randomElement()!,
                size: CGFloat.random(in: 4...10),
                opacity: 1.0
            )
            particles.append(particle)
            
            withAnimation(.easeOut(duration: 1.5).delay(Double(i) * 0.02)) {
                if let index = particles.firstIndex(where: { $0.id == i }) {
                    particles[index].position = CGPoint(
                        x: CGFloat.random(in: 0...size.width),
                        y: CGFloat.random(in: 0...size.height)
                    )
                    particles[index].opacity = 0
                }
            }
        }
    }
}

struct ConfettiParticle: Identifiable {
    let id: Int
    var position: CGPoint
    let color: Color
    let size: CGFloat
    var opacity: Double
}

// MARK: - Delivery Channel Selector

struct DeliveryChannelSelector: View {
    @Binding var selectedChannels: Set<String>
    
    var body: some View {
        VStack(spacing: 12) {
            ForEach(DeliveryChannel.allChannels) { channel in
                Button(action: {
                    toggleChannel(channel.value)
                }) {
                    HStack(spacing: 14) {
                        // Checkbox
                        ZStack {
                            RoundedRectangle(cornerRadius: 6)
                                .stroke(isSelected(channel.value) ? PSColors.primary : PSColors.cardBorder, lineWidth: 2)
                                .frame(width: 24, height: 24)
                            
                            if isSelected(channel.value) {
                                RoundedRectangle(cornerRadius: 6)
                                    .fill(PSColors.primary)
                                    .frame(width: 24, height: 24)
                                
                                Image(systemName: "checkmark")
                                    .font(.system(size: 12, weight: .bold))
                                    .foregroundColor(PSColors.onPrimary)
                            }
                        }
                        
                        // Icon
                        ZStack {
                            Circle()
                                .fill(isSelected(channel.value) ? PSColors.primary.opacity(0.15) : PSColors.cardBackground)
                                .frame(width: 40, height: 40)
                            
                            Image(systemName: channel.sfSymbol)
                                .font(.system(size: 16))
                                .foregroundColor(isSelected(channel.value) ? PSColors.primary : PSColors.textSecondary)
                        }
                        
                        // Label & Integration Badge
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text(channel.label)
                                    .font(PSTypography.body)
                                    .foregroundColor(isSelected(channel.value) ? PSColors.textPrimary : PSColors.textSecondary)
                                
                                if channel.requiresIntegration {
                                    IntegrationBadge()
                                }
                            }
                            
                            if channel.requiresIntegration, let hint = channel.integrationHint {
                                Text(hint)
                                    .font(PSTypography.caption)
                                    .foregroundColor(PSColors.textTertiary)
                            }
                        }
                        
                        Spacer()
                    }
                    .padding(.vertical, 10)
                    .padding(.horizontal, 12)
                    .background(
                        RoundedRectangle(cornerRadius: 12)
                            .fill(isSelected(channel.value) ? PSColors.primary.opacity(0.08) : Color.clear)
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 12)
                            .stroke(isSelected(channel.value) ? PSColors.primary.opacity(0.3) : Color.clear, lineWidth: 1)
                    )
                }
                .buttonStyle(.plain)
            }
            
            // Helper text
            if selectedChannels.isEmpty {
                Text("Select at least one delivery method")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.error)
            } else if hasIntegrationRequired {
                // Show integration guidance
                HStack(spacing: 8) {
                    Image(systemName: "sparkles")
                        .foregroundColor(PSColors.accent)
                        .font(.system(size: 14))
                    
                    Text("The Prophet will help you connect required services")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.accent)
                }
                .padding(.vertical, 8)
                .padding(.horizontal, 12)
                .background(PSColors.accent.opacity(0.1))
                .cornerRadius(8)
            } else {
                Text("Results will be delivered via \(selectedChannelsSummary)")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
            }
        }
    }
    
    private func isSelected(_ value: String) -> Bool {
        selectedChannels.contains(value)
    }
    
    private func toggleChannel(_ value: String) {
        if selectedChannels.contains(value) {
            selectedChannels.remove(value)
        } else {
            selectedChannels.insert(value)
        }
    }
    
    private var hasIntegrationRequired: Bool {
        DeliveryChannel.allChannels
            .filter { selectedChannels.contains($0.value) && $0.requiresIntegration }
            .count > 0
    }
    
    private var selectedChannelsSummary: String {
        let names = DeliveryChannel.allChannels
            .filter { selectedChannels.contains($0.value) }
            .map { $0.label }
        
        switch names.count {
        case 0: return ""
        case 1: return names[0]
        case 2: return "\(names[0]) and \(names[1])"
        default:
            let last = names.last!
            let rest = names.dropLast().joined(separator: ", ")
            return "\(rest), and \(last)"
        }
    }
}

// MARK: - Integration Badge

struct IntegrationBadge: View {
    var body: some View {
        HStack(spacing: 3) {
            Image(systemName: "link")
                .font(.system(size: 9, weight: .bold))
            Text("Integration")
                .font(.system(size: 10, weight: .semibold))
        }
        .foregroundColor(PSColors.accent)
        .padding(.horizontal, 6)
        .padding(.vertical, 3)
        .background(PSColors.accent.opacity(0.15))
        .cornerRadius(4)
    }
}

// MARK: - AI Tone Customizer

struct AIToneCustomizer: View {
    @Binding var selectedTone: String
    @Binding var examples: String
    let toneOptions: [(String, String, String)]? // (value, label, emoji)
    let allowExamples: Bool?
    let examplesPlaceholder: String?
    
    @State private var showExamples = false
    
    // Default tone options if not provided
    private var options: [(String, String, String)] {
        toneOptions ?? [
            ("casual", "Casual & Friendly", "😊"),
            ("professional", "Professional", "💼"),
            ("funny", "Funny & Playful", "😄"),
            ("warm", "Warm & Caring", "💕"),
        ]
    }
    
    var body: some View {
        VStack(spacing: 16) {
            // Tone Selection
            VStack(spacing: 10) {
                ForEach(options, id: \.0) { value, label, emoji in
                    Button(action: {
                        selectedTone = value
                    }) {
                        HStack(spacing: 12) {
                            // Emoji
                            Text(emoji)
                                .font(.system(size: 24))
                                .frame(width: 40, height: 40)
                                .background(
                                    Circle()
                                        .fill(selectedTone == value ? PSColors.primary.opacity(0.15) : PSColors.cardBackground)
                                )
                            
                            // Label
                            Text(label)
                                .font(PSTypography.body)
                                .foregroundColor(selectedTone == value ? PSColors.textPrimary : PSColors.textSecondary)
                            
                            Spacer()
                            
                            // Checkmark
                            if selectedTone == value {
                                Image(systemName: "checkmark.circle.fill")
                                    .foregroundColor(PSColors.primary)
                                    .font(.system(size: 22))
                            }
                        }
                        .padding(.vertical, 10)
                        .padding(.horizontal, 12)
                        .background(
                            RoundedRectangle(cornerRadius: 12)
                                .fill(selectedTone == value ? PSColors.primary.opacity(0.08) : Color.clear)
                        )
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(selectedTone == value ? PSColors.primary.opacity(0.3) : Color.clear, lineWidth: 1)
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
            
            // Examples Section (expandable)
            if allowExamples == true {
                VStack(alignment: .leading, spacing: 10) {
                    Button(action: {
                        withAnimation(.spring(response: 0.3)) {
                            showExamples.toggle()
                        }
                    }) {
                        HStack {
                            Image(systemName: "text.quote")
                                .foregroundColor(PSColors.primary)
                            
                            Text("Add examples (optional)")
                                .font(PSTypography.bodyBold)
                                .foregroundColor(PSColors.textPrimary)
                            
                            Spacer()
                            
                            Image(systemName: showExamples ? "chevron.up" : "chevron.down")
                                .foregroundColor(PSColors.textSecondary)
                                .font(.system(size: 14, weight: .semibold))
                        }
                        .padding(.vertical, 12)
                        .padding(.horizontal, 14)
                        .background(PSColors.cardBackground)
                        .cornerRadius(12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(PSColors.cardBorder, lineWidth: 1)
                        )
                    }
                    .buttonStyle(.plain)
                    
                    if showExamples {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Share examples of what you'd like:")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.textSecondary)
                            
                            TextField(
                                examplesPlaceholder ?? "e.g. \"Keep it short and sweet\"",
                                text: $examples,
                                axis: .vertical
                            )
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textPrimary)
                            .lineLimit(3...6)
                            .padding()
                            .background(PSColors.background)
                            .cornerRadius(12)
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(PSColors.cardBorder, lineWidth: 1)
                            )
                            
                            HStack(spacing: 6) {
                                Image(systemName: "sparkles")
                                    .font(.system(size: 12))
                                Text("The Prophet will learn from your examples")
                                    .font(PSTypography.caption)
                            }
                            .foregroundColor(PSColors.accent)
                        }
                        .transition(.opacity.combined(with: .move(edge: .top)))
                    }
                }
            }
        }
    }
}

// MARK: - Time Picker View

struct TimePickerView: View {
    @Binding var selectedTime: Date
    let label: String
    
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Image(systemName: "clock.fill")
                    .foregroundColor(PSColors.primary)
                    .font(.system(size: 20))
                
                DatePicker(
                    label,
                    selection: $selectedTime,
                    displayedComponents: .hourAndMinute
                )
                .datePickerStyle(.compact)
                .labelsHidden()
                .accentColor(PSColors.primary)
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
            
            // Display selected time nicely
            HStack(spacing: 4) {
                Image(systemName: "info.circle")
                    .font(.system(size: 12))
                Text("Will run daily at \(formattedTime)")
                    .font(PSTypography.caption)
            }
            .foregroundColor(PSColors.textSecondary)
        }
    }
    
    private var formattedTime: String {
        let formatter = DateFormatter()
        formatter.timeStyle = .short
        return formatter.string(from: selectedTime)
    }
}

// MARK: - Date Picker Field

struct DatePickerField: View {
    @Binding var selectedDate: Date
    let label: String
    
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Image(systemName: "calendar")
                    .foregroundColor(PSColors.primary)
                    .font(.system(size: 20))
                
                DatePicker(
                    label,
                    selection: $selectedDate,
                    displayedComponents: .date
                )
                .datePickerStyle(.compact)
                .labelsHidden()
                .accentColor(PSColors.primary)
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
            
            HStack(spacing: 4) {
                Image(systemName: "info.circle")
                    .font(.system(size: 12))
                Text(formattedDate)
                    .font(PSTypography.caption)
            }
            .foregroundColor(PSColors.textSecondary)
        }
    }
    
    private var formattedDate: String {
        let formatter = DateFormatter()
        formatter.dateStyle = .full
        return formatter.string(from: selectedDate)
    }
}

// MARK: - Date Time Picker Field

struct DateTimePickerField: View {
    @Binding var selectedDateTime: Date
    let label: String
    
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(spacing: 8) {
                // Date picker
                HStack {
                    Image(systemName: "calendar")
                        .foregroundColor(PSColors.primary)
                        .font(.system(size: 18))
                    
                    DatePicker(
                        "Date",
                        selection: $selectedDateTime,
                        displayedComponents: .date
                    )
                    .datePickerStyle(.compact)
                    .labelsHidden()
                    .accentColor(PSColors.primary)
                    
                    Spacer()
                }
                
                Divider()
                    .background(PSColors.cardBorder)
                
                // Time picker
                HStack {
                    Image(systemName: "clock.fill")
                        .foregroundColor(PSColors.primary)
                        .font(.system(size: 18))
                    
                    DatePicker(
                        "Time",
                        selection: $selectedDateTime,
                        displayedComponents: .hourAndMinute
                    )
                    .datePickerStyle(.compact)
                    .labelsHidden()
                    .accentColor(PSColors.primary)
                    
                    Spacer()
                }
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(PSColors.cardBorder, lineWidth: 1)
            )
            
            HStack(spacing: 4) {
                Image(systemName: "info.circle")
                    .font(.system(size: 12))
                Text(formattedDateTime)
                    .font(PSTypography.caption)
            }
            .foregroundColor(PSColors.textSecondary)
        }
    }
    
    private var formattedDateTime: String {
        let formatter = DateFormatter()
        formatter.dateStyle = .full
        formatter.timeStyle = .short
        return formatter.string(from: selectedDateTime)
    }
}

// MARK: - City/Location Field

struct CityLocationField: View {
    @Binding var text: String
    let placeholder: String
    @State private var isEditing = false
    @StateObject private var locationSearcher = LocationSearchCompleter()
    
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                Image(systemName: "location.fill")
                    .foregroundColor(PSColors.primary)
                    .font(.system(size: 18))
                
                TextField(placeholder, text: $text, onEditingChanged: { editing in
                    isEditing = editing
                })
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
                .autocorrectionDisabled()
                .textInputAutocapitalization(.words)
                .onChange(of: text) { _, newValue in
                    locationSearcher.searchQuery = newValue
                }
                
                if !text.isEmpty {
                    Button(action: { text = "" }) {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundColor(PSColors.textTertiary)
                    }
                }
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(isEditing ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
            )
            
            // Helper text
            if text.isEmpty && isEditing {
                Text("Type any city name (e.g., Los Gatos, CA)")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary)
                    .padding(.horizontal, 4)
            }
            
            // Suggestions dropdown from MapKit
            if isEditing && !locationSearcher.suggestions.isEmpty {
                VStack(spacing: 0) {
                    ForEach(locationSearcher.suggestions, id: \.self) { suggestion in
                        Button(action: {
                            text = suggestion
                            isEditing = false
                            locationSearcher.searchQuery = ""
                            UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
                        }) {
                            HStack {
                                Image(systemName: "mappin.circle.fill")
                                    .foregroundColor(PSColors.textTertiary)
                                Text(suggestion)
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                                Spacer()
                            }
                            .padding(.horizontal, 12)
                            .padding(.vertical, 10)
                        }
                        
                        if suggestion != locationSearcher.suggestions.last {
                            Divider()
                                .background(PSColors.cardBorder)
                        }
                    }
                }
                .background(PSColors.cardBackground)
                .cornerRadius(8)
                .overlay(
                    RoundedRectangle(cornerRadius: 8)
                        .stroke(PSColors.cardBorder, lineWidth: 1)
                )
            }
            
            // Use current location hint
            Button(action: {
                // In a full implementation, this would request location permission
                // and get the user's current city
                text = "San Francisco, CA" // Placeholder
            }) {
                HStack(spacing: 6) {
                    Image(systemName: "location.circle")
                        .font(.system(size: 14))
                    Text("Use current location")
                        .font(PSTypography.caption)
                }
                .foregroundColor(PSColors.primary)
            }
        }
    }
}

// MARK: - Address Field

struct AddressField: View {
    @Binding var text: String
    let placeholder: String
    @FocusState private var isFocused: Bool
    
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 12) {
                Image(systemName: "mappin.and.ellipse")
                    .foregroundColor(PSColors.primary)
                    .font(.system(size: 18))
                    .padding(.top, 2)
                
                TextField(placeholder, text: $text, axis: .vertical)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textPrimary)
                    .lineLimit(2...4)
                    .focused($isFocused)
                    .textInputAutocapitalization(.words)
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(isFocused ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
            )
            
            HStack(spacing: 6) {
                Image(systemName: "info.circle")
                    .font(.system(size: 12))
                Text("Street address, city, state/country")
                    .font(PSTypography.caption)
            }
            .foregroundColor(PSColors.textTertiary)
        }
    }
}

// MARK: - Number Field

struct NumberField: View {
    @Binding var text: String
    let placeholder: String
    let isCurrency: Bool
    @FocusState private var isFocused: Bool
    
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                if isCurrency {
                    Text("$")
                        .font(.system(size: 24, weight: .semibold))
                        .foregroundColor(PSColors.primary)
                } else {
                    Image(systemName: "number")
                        .foregroundColor(PSColors.primary)
                        .font(.system(size: 18))
                }
                
                TextField(placeholder, text: $text)
                    .font(.system(size: 24, weight: .medium, design: .rounded))
                    .foregroundColor(PSColors.textPrimary)
                    .keyboardType(isCurrency ? .decimalPad : .numberPad)
                    .focused($isFocused)
                
                if !text.isEmpty {
                    Button(action: { text = "" }) {
                        Image(systemName: "xmark.circle.fill")
                            .foregroundColor(PSColors.textTertiary)
                    }
                }
            }
            .padding()
            .background(PSColors.cardBackground)
            .cornerRadius(12)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(isFocused ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
            )
        }
    }
}

#Preview {
    // Preview disabled - templates now come from database
    // Use a real template from API in development
    SmartPromptFlowView(
        template: ProphecyTemplate(
            id: "text-mom",
            name: "Text Mom",
            description: "Auto-sends a 'Hey mom, doing good!' text every few days",
            category: .social,
            usedBy: 0,
            icon: "💕",
            viralHook: "Preview template"
        )
    )
    .environmentObject(AppState())
}
