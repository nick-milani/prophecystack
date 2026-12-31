import SwiftUI

// MARK: - Image Validation Helper

/// Check if a string is a valid image URL (not an emoji or invalid)
/// This should be used before attempting to load any image
func isValidImageURL(_ urlString: String) -> Bool {
    // If it's just an emoji (single character or very short), it's not a URL
    if urlString.count <= 2 {
        return false
    }
    
    // Check if it starts with http:// or https://
    guard urlString.hasPrefix("http://") || urlString.hasPrefix("https://") else {
        return false
    }
    
    // Try to create a URL to validate
    return URL(string: urlString) != nil
}

// MARK: - Markdown Helpers

/// Preprocess text to normalize line breaks and prepare for rendering
private func preprocessText(_ text: String) -> String {
    var processed = text
    
    // Handle literal escaped newlines (when \n appears as text, not as actual newline)
    // This happens when JSON content has escaped newlines that weren't decoded
    processed = processed.replacingOccurrences(of: "\\n", with: "\n")
    
    // Handle bullet point separators that should become line breaks
    processed = processed.replacingOccurrences(of: ".• ", with: ".\n• ")
    processed = processed.replacingOccurrences(of: ". • ", with: ".\n• ")
    
    // Normalize line endings (handle Windows \r\n and old Mac \r)
    processed = processed.replacingOccurrences(of: "\r\n", with: "\n")
    processed = processed.replacingOccurrences(of: "\r", with: "\n")
    
    // Add line break after bold section headers (common pattern: **Title**Content)
    if let regex = try? NSRegularExpression(pattern: "(\\*\\*[^*]+\\*\\*)([A-Za-z])", options: []) {
        let range = NSRange(processed.startIndex..., in: processed)
        processed = regex.stringByReplacingMatches(in: processed, options: [], range: range, withTemplate: "$1\n$2")
    }
    
    return processed
}

/// Render text with markdown support, preserving line breaks
/// This splits by newlines and renders each paragraph with markdown
@ViewBuilder
private func renderMarkdownText(_ text: String, font: Font, color: Color) -> some View {
    let processed = preprocessText(text)
    let paragraphs = processed.components(separatedBy: "\n").filter { !$0.isEmpty }
    
    VStack(alignment: .leading, spacing: 8) {
        ForEach(Array(paragraphs.enumerated()), id: \.offset) { _, paragraph in
            if let attributed = try? AttributedString(markdown: paragraph) {
                Text(attributed)
                    .font(font)
                    .foregroundColor(color)
            } else {
                Text(paragraph)
                    .font(font)
                    .foregroundColor(color)
            }
        }
    }
}

/// Legacy function for backward compatibility - now calls preprocessText
private func preprocessMarkdown(_ text: String) -> String {
    return preprocessText(text)
}

// MARK: - Output Style Container

/// Container view that renders the appropriate output style based on prophecy settings
struct OutputStyleView: View {
    let run: ProphecyRun
    let outputStyle: OutputStyle
    let prophecyIcon: String
    /// Binding to track current carousel index (for sharing the viewed card)
    var currentCarouselIndex: Binding<Int>?
    
    // Internal state for carousel when no binding is provided
    @State private var internalCarouselIndex = 0

    var body: some View {
        switch outputStyle {
        case .text:
            TextOutputView(run: run, prophecyIcon: prophecyIcon)
        case .carousel:
            CarouselOutputView(
                run: run,
                prophecyIcon: prophecyIcon,
                currentIndex: currentCarouselIndex ?? $internalCarouselIndex
            )
        case .list:
            ListOutputView(run: run, prophecyIcon: prophecyIcon)
        case .cards:
            CardsOutputView(run: run, prophecyIcon: prophecyIcon)
        case .grid:
            GridOutputView(run: run, prophecyIcon: prophecyIcon)
        case .stats:
            StatsOutputView(run: run, prophecyIcon: prophecyIcon)
        case .summary:
            SummaryOutputView(run: run, prophecyIcon: prophecyIcon)
        }
    }
}

// MARK: - Text Output (Default)

struct TextOutputView: View {
    let run: ProphecyRun
    let prophecyIcon: String

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Images at TOP - prominent display
            if let images = run.images, !images.isEmpty {
                // Filter out invalid image URLs (emojis, etc.)
                let validImages = images.filter { isValidImageURL($0) }
                
                if validImages.count == 1 {
                    // Single image - full width, respect aspect ratio
                    if let imageUrl = validImages.first, let url = URL(string: imageUrl) {
                        AsyncImage(url: url) { image in
                            image
                                .resizable()
                                .aspectRatio(contentMode: .fit)
                        } placeholder: {
                            ZStack {
                                Rectangle()
                                    .fill(PSColors.cardBackground)
                                ProgressView()
                            }
                        }
                        .frame(maxWidth: .infinity)
                        .frame(maxHeight: 400)
                        .cornerRadius(16)
                        .clipped()
                    }
                } else if validImages.count > 1 {
                    // Multiple images - horizontal scroll, respect aspect ratio
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 12) {
                            ForEach(validImages, id: \.self) { imageUrl in
                                if let url = URL(string: imageUrl) {
                                    AsyncImage(url: url) { image in
                                        image
                                            .resizable()
                                            .aspectRatio(contentMode: .fit)
                                    } placeholder: {
                                        ZStack {
                                            Rectangle()
                                                .fill(PSColors.cardBackground)
                                            ProgressView()
                                        }
                                    }
                                    .frame(width: 280)
                                    .frame(maxHeight: 300)
                                    .cornerRadius(12)
                                    .clipped()
                                }
                            }
                        }
                    }
                }
            }
            
            // Headline - render with line breaks preserved
            if let headline = run.headline {
                renderMarkdownText(headline, font: PSTypography.headline, color: PSColors.textPrimary)
            }

            // Preview text - render with line breaks preserved
            if let preview = run.preview {
                renderMarkdownText(preview, font: PSTypography.body, color: PSColors.textSecondary)
            }

            // Full content - render with line breaks preserved
            if let fullContent = run.fullContent, !fullContent.isEmpty {
                renderMarkdownText(fullContent, font: PSTypography.body, color: PSColors.textPrimary)
            }
        }
        .padding()
    }
}

// MARK: - Carousel Output

struct CarouselOutputView: View {
    let run: ProphecyRun
    let prophecyIcon: String
    @Binding var currentIndex: Int

    var body: some View {
        VStack(spacing: 16) {
            // Headline - render with line breaks preserved
            if let headline = run.headline {
                renderMarkdownText(headline, font: PSTypography.headline, color: PSColors.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal)
            }

            // Preview text (show before items) - render with line breaks preserved
            if let preview = run.preview, (run.items?.isEmpty ?? true) {
                renderMarkdownText(preview, font: PSTypography.body, color: PSColors.textSecondary)
                    .padding(.horizontal)
            }

            // Carousel of items
            if let items = run.items, !items.isEmpty {
                // For single item, show hero card layout with description
                if items.count == 1 {
                    let item = items[0]
                    VStack(alignment: .leading, spacing: 16) {
                        // Hero image - handle both URLs and emojis
                        if let imageValue = item.image {
                            if isValidImageURL(imageValue), let url = URL(string: imageValue) {
                                // Valid URL - load as image
                                AsyncImage(url: url) { image in
                                    image
                                        .resizable()
                                        .aspectRatio(contentMode: .fit)
                                } placeholder: {
                                    ZStack {
                                        Rectangle()
                                            .fill(PSColors.background)
                                        ProgressView()
                                    }
                                }
                                .frame(maxWidth: .infinity)
                                .frame(maxHeight: 400)
                                .cornerRadius(16)
                                .clipped()
                            } else {
                                // Not a valid URL - treat as emoji/text and display directly
                                Text(imageValue)
                                    .font(.system(size: 80))
                                    .frame(maxWidth: .infinity)
                                    .frame(height: 200)
                            }
                        }
                        
                        // Title
                        Text(item.label)
                            .font(PSTypography.headline)
                            .foregroundColor(PSColors.textPrimary)
                        
                        // Subtitle (year, developer, etc.)
                        if let sublabel = item.sublabel {
                            Text(sublabel)
                                .font(PSTypography.subheadline)
                                .foregroundColor(PSColors.textSecondary)
                        }
                        
                        // Description (from preview or fullContent) - render markdown
                        if let description = run.preview ?? run.fullContent, !description.isEmpty {
                            let processedDescription = preprocessMarkdown(description)
                            
                            if let attributedString = try? AttributedString(markdown: processedDescription) {
                                Text(attributedString)
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                                    .lineSpacing(4)
                                    .fixedSize(horizontal: false, vertical: true)
                            } else {
                                // Fallback: preserve line breaks in plain text
                                Text(description.replacingOccurrences(of: "\n", with: "\n"))
                                    .font(PSTypography.body)
                                    .foregroundColor(PSColors.textPrimary)
                                    .lineSpacing(4)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                    .padding(.horizontal)
                } else {
                    // Multiple items - use carousel
                    TabView(selection: $currentIndex) {
                        ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                            CarouselCardView(item: item)
                                .tag(index)
                        }
                    }
                    .tabViewStyle(.page(indexDisplayMode: .never))
                    .frame(height: 300) // Increased for larger hero images
                    .onChange(of: currentIndex) { oldValue, newValue in
                        // Ensure index stays in bounds
                        let clampedIndex = min(max(newValue, 0), items.count - 1)
                        if clampedIndex != newValue {
                            // Only update if we need to clamp - don't interfere with normal updates
                            DispatchQueue.main.async {
                                currentIndex = clampedIndex
                            }
                        }
                    }

                    // Custom page indicator (more visible)
                    HStack(spacing: 6) {
                        ForEach(0..<items.count, id: \.self) { index in
                            Circle()
                                .fill(index == currentIndex ? PSColors.primary : PSColors.textTertiary.opacity(0.3))
                                .frame(width: 8, height: 8)
                                .animation(.easeInOut(duration: 0.2), value: currentIndex)
                        }
                    }
                    .padding(.top, 4)
                }
            } else if let preview = run.preview {
                // Show preview when no items (fallback)
                if let attributedString = try? AttributedString(markdown: preview) {
                    Text(attributedString)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                        .padding(.horizontal)
                } else {
                    Text(preview)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                        .padding(.horizontal)
                }
            }
        }
        .padding(.vertical)
    }
}

struct CarouselCardView: View {
    let item: ResultItem
    @State private var isPressed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Image (if available) - handle both URLs and emojis
            // Square aspect ratio (width = height), unless image is smaller than card width
            if let imageValue = item.image {
                if isValidImageURL(imageValue), let url = URL(string: imageValue) {
                    // Valid URL - load as image
                    AsyncImage(url: url) { image in
                        image
                            .resizable()
                            .aspectRatio(contentMode: .fit) // Fit preserves aspect ratio if image is smaller
                    } placeholder: {
                        ZStack {
                            Rectangle()
                                .fill(PSColors.background)
                            ProgressView()
                        }
                    }
                    .aspectRatio(1, contentMode: .fit) // Square container (width = height)
                    .frame(maxWidth: .infinity) // Full width of card
                    .cornerRadius(12)
                    .clipped()
                } else {
                    // Not a valid URL - treat as emoji/text and display directly
                    HStack {
                        Spacer()
                        Text(imageValue)
                            .font(.system(size: 32))
                        Spacer()
                    }
                }
            } else if let emoji = item.emoji {
                // Emoji fallback (from item.emoji field) - centered
                HStack {
                    Spacer()
                    Text(emoji)
                        .font(.system(size: 32))
                    Spacer()
                }
            } else {
                // Icon fallback - centered
                HStack {
                    Spacer()
                    Image(systemName: item.icon)
                        .font(.system(size: 28))
                        .foregroundColor(PSColors.primary)
                    Spacer()
                }
            }

            // Label (title) - left aligned, render markdown, make clickable if URL exists
            if let attributedLabel = try? AttributedString(markdown: item.label) {
                Text(attributedLabel)
                    .font(PSTypography.headline)
                    .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                    .lineLimit(nil) // Allow full title
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .underline(item.url != nil)
            } else {
                Text(item.label)
                    .font(PSTypography.headline)
                    .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                    .lineLimit(nil) // Allow full title
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .underline(item.url != nil)
            }

            // Sublabel (meta info like year, developer) - render markdown with line break preprocessing
            if let sublabel = item.sublabel {
                let processedSublabel = preprocessMarkdown(sublabel)
                if let attributedSublabel = try? AttributedString(markdown: processedSublabel) {
                    Text(attributedSublabel)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                        .lineLimit(nil) // Allow full subtitle
                } else {
                    Text(sublabel)
                        .font(PSTypography.body)
                        .foregroundColor(PSColors.textSecondary)
                        .lineLimit(nil) // Allow full subtitle
                }
            }

            Spacer()
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(isPressed ? PSColors.cardBackground.opacity(0.7) : PSColors.cardBackground)
        .cornerRadius(16)
        .padding(.horizontal, 20)
        .onTapGesture {
            if let urlString = item.url, let url = URL(string: urlString) {
                UIApplication.shared.open(url)
            }
        }
        .onLongPressGesture(minimumDuration: 0, maximumDistance: .infinity, pressing: { pressing in
            isPressed = pressing
        }, perform: {})
    }
}

// MARK: - List Output

struct ListOutputView: View {
    let run: ProphecyRun
    let prophecyIcon: String

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Headline - render with line breaks preserved
            if let headline = run.headline {
                renderMarkdownText(headline, font: PSTypography.headline, color: PSColors.textPrimary)
            }

            // Preview text - render with line breaks preserved
            if let preview = run.preview {
                renderMarkdownText(preview, font: PSTypography.body, color: PSColors.textSecondary)
            }

            // List items
            if let items = run.items, !items.isEmpty {
                VStack(spacing: 8) {
                    ForEach(items) { item in
                        ListItemRow(item: item)
                    }
                }
            }
        }
        .padding()
    }
}

struct ListItemRow: View {
    let item: ResultItem
    @State private var isPressed = false

    var body: some View {
        HStack(spacing: 12) {
            // Image/Icon/Emoji - handle both image URLs and emojis in image field
            if let imageValue = item.image {
                // Check if it's a valid image URL
                if isValidImageURL(imageValue), let url = URL(string: imageValue) {
                    // Valid URL - load as image
                    AsyncImage(url: url) { image in
                        image
                            .resizable()
                            .aspectRatio(contentMode: .fill)
                    } placeholder: {
                        ZStack {
                            Rectangle()
                                .fill(PSColors.background)
                            ProgressView()
                                .scaleEffect(0.6)
                        }
                    }
                    .frame(width: 40, height: 40)
                    .cornerRadius(8)
                    .clipped()
                } else {
                    // Not a valid URL - treat as emoji/text and display directly
                    Text(imageValue)
                        .font(.system(size: 20))
                        .frame(width: 40)
                }
            } else if let emoji = item.emoji {
                // Emoji fallback (from item.emoji field)
                Text(emoji)
                    .font(.system(size: 20))
                    .frame(width: 40)
            } else {
                // Icon fallback
                Image(systemName: item.icon)
                    .font(.system(size: 16))
                    .foregroundColor(PSColors.primary)
                    .frame(width: 40)
            }

            // Content
            VStack(alignment: .leading, spacing: 4) {
                // Label - render markdown, make clickable if URL exists
                if let attributedLabel = try? AttributedString(markdown: item.label) {
                    Text(attributedLabel)
                        .font(PSTypography.body)
                        .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                        .lineLimit(nil)
                        .underline(item.url != nil)
                } else {
                    Text(item.label)
                        .font(PSTypography.body)
                        .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                        .lineLimit(nil)
                        .underline(item.url != nil)
                }

                // Sublabel - render markdown with line break preprocessing
                if let sublabel = item.sublabel {
                    let processedSublabel = preprocessMarkdown(sublabel)
                    if let attributedSublabel = try? AttributedString(markdown: processedSublabel) {
                        Text(attributedSublabel)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                            .lineLimit(nil)
                    } else {
                        Text(sublabel)
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textSecondary)
                            .lineLimit(nil)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Spacer()
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 12)
        .background(isPressed ? PSColors.cardBackground.opacity(0.7) : PSColors.cardBackground)
        .cornerRadius(10)
        .onTapGesture {
            if let urlString = item.url, let url = URL(string: urlString) {
                UIApplication.shared.open(url)
            }
        }
        .onLongPressGesture(minimumDuration: 0, maximumDistance: .infinity, pressing: { pressing in
            isPressed = pressing
        }, perform: {})
    }
}

// MARK: - Cards Output

struct CardsOutputView: View {
    let run: ProphecyRun
    let prophecyIcon: String

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Headline - render with line breaks preserved
            if let headline = run.headline {
                renderMarkdownText(headline, font: PSTypography.headline, color: PSColors.textPrimary)
            }

            // Preview text - render with line breaks preserved
            if let preview = run.preview {
                renderMarkdownText(preview, font: PSTypography.body, color: PSColors.textSecondary)
            }

            // Stacked cards
            if let items = run.items, !items.isEmpty {
                VStack(spacing: 12) {
                    ForEach(items) { item in
                        StackedCardView(item: item)
                    }
                }
            }
        }
        .padding()
    }
}

struct StackedCardView: View {
    let item: ResultItem
    @State private var isPressed = false

    var body: some View {
        HStack(spacing: 16) {
            // Image (if available) - handle both URLs and emojis
            if let imageValue = item.image {
                if isValidImageURL(imageValue), let url = URL(string: imageValue) {
                    // Valid URL - load as image
                    AsyncImage(url: url) { image in
                        image
                            .resizable()
                            .aspectRatio(contentMode: .fill)
                    } placeholder: {
                        ZStack {
                            Rectangle()
                                .fill(PSColors.background)
                            ProgressView()
                        }
                    }
                    .frame(width: 60, height: 60)
                    .cornerRadius(12)
                    .clipped()
                } else {
                    // Not a valid URL - treat as emoji/text and display directly
                    Text(imageValue)
                        .font(.system(size: 36))
                }
            } else if let emoji = item.emoji {
                // Emoji fallback (from item.emoji field)
                Text(emoji)
                    .font(.system(size: 36))
            } else {
                // Icon fallback
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 50, height: 50)

                    Image(systemName: item.icon)
                        .font(.system(size: 22))
                        .foregroundColor(PSColors.primary)
                }
            }

            // Content
            VStack(alignment: .leading, spacing: 4) {
                // Label - render markdown, make clickable if URL exists
                if let attributedLabel = try? AttributedString(markdown: item.label) {
                    Text(attributedLabel)
                        .font(PSTypography.headline)
                        .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                        .lineLimit(nil)
                        .underline(item.url != nil)
                } else {
                    Text(item.label)
                        .font(PSTypography.headline)
                        .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                        .lineLimit(nil)
                        .underline(item.url != nil)
                }

                // Sublabel - render markdown with line break preprocessing
                if let sublabel = item.sublabel {
                    let processedSublabel = preprocessMarkdown(sublabel)
                    if let attributedSublabel = try? AttributedString(markdown: processedSublabel) {
                        Text(attributedSublabel)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .lineLimit(nil)
                    } else {
                        Text(sublabel)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                            .lineLimit(nil)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Spacer()
        }
        .padding()
        .background(isPressed ? PSColors.cardBackground.opacity(0.7) : PSColors.cardBackground)
        .cornerRadius(16)
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
        .onTapGesture {
            if let urlString = item.url, let url = URL(string: urlString) {
                UIApplication.shared.open(url)
            }
        }
        .onLongPressGesture(minimumDuration: 0, maximumDistance: .infinity, pressing: { pressing in
            isPressed = pressing
        }, perform: {})
    }
}

// MARK: - Grid Output (Horizontal Cards)

struct GridOutputView: View {
    let run: ProphecyRun
    let prophecyIcon: String

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Headline - render with line breaks preserved
            if let headline = run.headline {
                renderMarkdownText(headline, font: PSTypography.headline, color: PSColors.textPrimary)
            }

            // Preview text - render with line breaks preserved
            if let preview = run.preview {
                renderMarkdownText(preview, font: PSTypography.body, color: PSColors.textSecondary)
            }

            // Grid of cards (2-3 per row based on content)
            if let items = run.items, !items.isEmpty {
                // Determine column count based on content
                // Use 3 columns if items have minimal text (just icons/emojis)
                // Use 2 columns if items have more text (labels + sublabels)
                let hasLongText = items.contains { item in
                    (item.label.count > 15) || (item.sublabel?.count ?? 0 > 20)
                }
                let columnCount = hasLongText ? 2 : 3
                
                LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: columnCount), spacing: 12) {
                    ForEach(items) { item in
                        GridCardView(item: item)
                    }
                }
            }
        }
        .padding()
    }
}

struct GridCardView: View {
    let item: ResultItem
    @State private var isPressed = false
    
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            // Image (if available) - handle both URLs and emojis
            if let imageValue = item.image {
                if isValidImageURL(imageValue), let url = URL(string: imageValue) {
                    // Valid URL - load as image
                    AsyncImage(url: url) { image in
                        image
                            .resizable()
                            .aspectRatio(contentMode: .fill)
                    } placeholder: {
                        ZStack {
                            Rectangle()
                                .fill(PSColors.background)
                            ProgressView()
                        }
                    }
                    .frame(height: 80)
                    .frame(maxWidth: .infinity)
                    .cornerRadius(8)
                    .clipped()
                } else {
                    // Not a valid URL - treat as emoji/text and display directly
                    Text(imageValue)
                        .font(.system(size: 32))
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            } else if let emoji = item.emoji {
                // Emoji fallback (from item.emoji field)
                Text(emoji)
                    .font(.system(size: 32))
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                // Icon fallback
                ZStack {
                    Circle()
                        .fill(PSColors.primary.opacity(0.15))
                        .frame(width: 40, height: 40)
                    
                    Image(systemName: item.icon)
                        .font(.system(size: 20))
                        .foregroundColor(PSColors.primary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            
            // Label - render markdown, make clickable if URL exists
            if let attributedLabel = try? AttributedString(markdown: item.label) {
                Text(attributedLabel)
                    .font(PSTypography.bodyBold)
                    .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                    .lineLimit(2)
                    .underline(item.url != nil)
            } else {
                Text(item.label)
                    .font(PSTypography.bodyBold)
                    .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                    .lineLimit(2)
                    .underline(item.url != nil)
            }
            
            // Sublabel - render markdown
            if let sublabel = item.sublabel {
                if let attributedSublabel = try? AttributedString(markdown: sublabel) {
                    Text(attributedSublabel)
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                        .lineLimit(2)
                } else {
                    Text(sublabel)
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                        .lineLimit(2)
                }
            }
        }
        .padding()
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(isPressed ? PSColors.cardBackground.opacity(0.7) : PSColors.cardBackground)
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(PSColors.cardBorder, lineWidth: 1)
        )
        .onTapGesture {
            if let urlString = item.url, let url = URL(string: urlString) {
                UIApplication.shared.open(url)
            }
        }
        .onLongPressGesture(minimumDuration: 0, maximumDistance: .infinity, pressing: { pressing in
            isPressed = pressing
        }, perform: {})
    }
}

// MARK: - Stats Output

struct StatsOutputView: View {
    let run: ProphecyRun
    let prophecyIcon: String

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            // Headline - render with line breaks preserved
            if let headline = run.headline {
                renderMarkdownText(headline, font: PSTypography.headline, color: PSColors.textPrimary)
            }

            // Preview text - render with line breaks preserved
            if let preview = run.preview {
                renderMarkdownText(preview, font: PSTypography.body, color: PSColors.textSecondary)
            }

            // Stats grid
            if let stats = run.stats, !stats.isEmpty {
                LazyVGrid(columns: [
                    GridItem(.flexible()),
                    GridItem(.flexible())
                ], spacing: 12) {
                    ForEach(stats) { stat in
                        StatCardView(stat: stat)
                    }
                }
            } else if let items = run.items, !items.isEmpty {
                // Fallback to items if no stats
                LazyVGrid(columns: [
                    GridItem(.flexible()),
                    GridItem(.flexible())
                ], spacing: 12) {
                    ForEach(items) { item in
                        StatCardFromItemView(item: item)
                    }
                }
            } else if let preview = run.preview {
                Text(preview)
                    .font(PSTypography.body)
                    .foregroundColor(PSColors.textSecondary)
            }
        }
        .padding()
    }
}

struct StatCardView: View {
    let stat: StatItem

    var body: some View {
        VStack(spacing: 8) {
            // Emoji
            if let emoji = stat.emoji {
                Text(emoji)
                    .font(.system(size: 24))
            }

            // Big value
            HStack(spacing: 4) {
                Text(stat.value)
                    .font(.system(size: 32, weight: .bold, design: .rounded))
                    .foregroundColor(PSColors.textPrimary)

                // Trend indicator
                if let trend = stat.trend {
                    Image(systemName: trend.icon)
                        .font(.system(size: 14, weight: .bold))
                        .foregroundColor(trendColor(for: trend))
                }
            }

            // Label
            Text(stat.label)
                .font(PSTypography.caption)
                .foregroundColor(PSColors.textSecondary)
        }
        .frame(maxWidth: .infinity)
        .padding()
        .background(PSColors.cardBackground)
        .cornerRadius(16)
    }

    private func trendColor(for trend: StatTrend) -> Color {
        switch trend {
        case .up: return PSColors.success
        case .down: return PSColors.error
        case .neutral: return PSColors.textTertiary
        }
    }
}

struct StatCardFromItemView: View {
    let item: ResultItem
    @State private var isPressed = false

    var body: some View {
        VStack(spacing: 8) {
            // Image (if available) - handle both URLs and emojis
            if let imageValue = item.image {
                if isValidImageURL(imageValue), let url = URL(string: imageValue) {
                    // Valid URL - load as image
                    AsyncImage(url: url) { image in
                        image
                            .resizable()
                            .aspectRatio(contentMode: .fill)
                    } placeholder: {
                        ZStack {
                            Rectangle()
                                .fill(PSColors.background)
                            ProgressView()
                                .scaleEffect(0.6)
                        }
                    }
                    .frame(width: 50, height: 50)
                    .cornerRadius(10)
                    .clipped()
                } else {
                    // Not a valid URL - treat as emoji/text and display directly
                    Text(imageValue)
                        .font(.system(size: 24))
                }
            } else if let emoji = item.emoji {
                // Emoji fallback (from item.emoji field)
                Text(emoji)
                    .font(.system(size: 24))
            }

            // Label as "value" - make clickable if URL exists
            Text(item.label)
                .font(.system(size: 24, weight: .bold, design: .rounded))
                .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .underline(item.url != nil)

            // Sublabel
            if let sublabel = item.sublabel {
                Text(sublabel)
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textSecondary)
            }
        }
        .frame(maxWidth: .infinity)
        .padding()
        .background(isPressed ? PSColors.cardBackground.opacity(0.7) : PSColors.cardBackground)
        .cornerRadius(16)
        .onTapGesture {
            if let urlString = item.url, let url = URL(string: urlString) {
                UIApplication.shared.open(url)
            }
        }
        .onLongPressGesture(minimumDuration: 0, maximumDistance: .infinity, pressing: { pressing in
            isPressed = pressing
        }, perform: {})
    }
}

// MARK: - Summary Output

struct SummaryOutputView: View {
    let run: ProphecyRun
    let prophecyIcon: String
    @State private var isExpanded = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Headline - render with line breaks preserved
            if let headline = run.headline {
                renderMarkdownText(headline, font: PSTypography.title3, color: PSColors.textPrimary)
            }

            // Preview/summary - render with line breaks preserved
            if let preview = run.preview {
                renderMarkdownText(preview, font: PSTypography.body, color: PSColors.textSecondary)
            }

            // Key points (from items)
            if let items = run.items, !items.isEmpty {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(items.prefix(isExpanded ? items.count : 3)) { item in
                        HStack(alignment: .top, spacing: 8) {
                            // Image (if available) - handle both URLs and emojis
                            if let imageValue = item.image {
                                if isValidImageURL(imageValue), let url = URL(string: imageValue) {
                                    // Valid URL - load as image
                                    AsyncImage(url: url) { image in
                                        image
                                            .resizable()
                                            .aspectRatio(contentMode: .fill)
                                    } placeholder: {
                                        Rectangle()
                                            .fill(PSColors.background)
                                    }
                                    .frame(width: 20, height: 20)
                                    .cornerRadius(4)
                                    .clipped()
                                } else {
                                    // Not a valid URL - treat as emoji/text and display directly
                                    Text(imageValue)
                                        .font(.system(size: 14))
                                }
                            } else if let emoji = item.emoji {
                                // Emoji fallback (from item.emoji field)
                                Text(emoji)
                                    .font(.system(size: 14))
                            } else {
                                Text("•")
                                    .foregroundColor(PSColors.primary)
                            }

                            Text(item.label)
                                .font(PSTypography.body)
                                .foregroundColor(item.url != nil ? PSColors.primary : PSColors.textPrimary)
                                .underline(item.url != nil)
                        }
                        .onTapGesture {
                            if let urlString = item.url, let url = URL(string: urlString) {
                                UIApplication.shared.open(url)
                            }
                        }
                    }

                    if items.count > 3 {
                        Button(action: { withAnimation { isExpanded.toggle() } }) {
                            Text(isExpanded ? "Show less" : "Show \(items.count - 3) more")
                                .font(PSTypography.caption)
                                .foregroundColor(PSColors.primary)
                        }
                    }
                }
                .padding(.top, 8)
            }

            // Full content expandable - render with line breaks preserved
            if let fullContent = run.fullContent, !fullContent.isEmpty {
                DisclosureGroup("Read more") {
                    renderMarkdownText(fullContent, font: PSTypography.body, color: PSColors.textPrimary)
                        .padding(.top, 8)
                }
                .tint(PSColors.primary)
                .padding(.top, 8)
            }
        }
        .padding()
    }
}

// MARK: - Preview

#Preview("Text Style") {
    OutputStyleView(
        run: ProphecyRun(
            timestamp: Date(),
            headline: "Weather Update",
            preview: "Sunny day ahead with temperatures reaching 72°F",
            fullContent: "Extended forecast shows clear skies for the next 3 days."
        ),
        outputStyle: .text,
        prophecyIcon: "sun.max",
        currentCarouselIndex: nil
    )
    .background(PSColors.background)
}

#Preview("Stats Style") {
    OutputStyleView(
        run: ProphecyRun(
            timestamp: Date(),
            headline: "Berlin Weather",
            stats: [
                StatItem(value: "72°", label: "Temperature", emoji: "🌡️", trend: .up),
                StatItem(value: "45%", label: "Humidity", emoji: "💧"),
                StatItem(value: "12mph", label: "Wind", emoji: "💨"),
                StatItem(value: "UV 6", label: "UV Index", emoji: "☀️", trend: .down)
            ]
        ),
        outputStyle: .stats,
        prophecyIcon: "cloud.sun",
        currentCarouselIndex: nil
    )
    .background(PSColors.background)
}

#Preview("List Style") {
    OutputStyleView(
        run: ProphecyRun(
            timestamp: Date(),
            headline: "Today's Tasks",
            items: [
                ResultItem(icon: "checkmark.circle", emoji: "✅", label: "Review PRs", sublabel: "3 pending"),
                ResultItem(icon: "video", emoji: "📹", label: "Team standup", sublabel: "10:00 AM"),
                ResultItem(icon: "doc.text", emoji: "📝", label: "Update docs", sublabel: "API changes")
            ]
        ),
        outputStyle: .list,
        prophecyIcon: "list.bullet",
        currentCarouselIndex: nil
    )
    .background(PSColors.background)
}
