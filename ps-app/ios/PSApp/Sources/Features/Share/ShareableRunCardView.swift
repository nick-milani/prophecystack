import SwiftUI

/// A view that renders a prophecy run as a shareable card image
/// Note: Uses isValidImageURL from OutputStyleViews.swift
struct ShareableRunCardView: View {
    let run: ProphecyRun
    let prophecyName: String
    let prophecyIcon: String
    let outputStyle: OutputStyle
    /// For carousel output style: which card index to show (defaults to 0)
    var selectedCarouselIndex: Int = 0
    /// Pre-loaded images for rendering (ImageRenderer doesn't work with AsyncImage)
    var preloadedImages: [UIImage] = []
    /// Image position preference: "top" or "bottom" (default: top)
    var imagePosition: String = "top"
    
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Header with prophecy name and icon
            HStack(spacing: 12) {
                    ZStack {
                        Circle()
                            .fill(PSColors.primary.opacity(0.15))
                            .frame(width: 80, height: 80)
                        
                        Text(prophecyIcon)
                            .font(.system(size: 40))
                    }
                
                VStack(alignment: .leading, spacing: 4) {
                    Text(prophecyName)
                        .font(.system(size: 32, weight: .bold))
                        .foregroundColor(PSColors.textPrimary)
                }
                
                Spacer()
            }
            .padding(40) // ~2% of height (1920)
            .background(PSColors.cardBackground)
            
            // Content area - render based on output style
            VStack(alignment: .leading, spacing: 20) {
                // Headline
                if let headline = run.headline, headline != "Run completed" && !headline.isEmpty {
                    Text(headline)
                        .font(.system(size: 32, weight: .semibold))
                        .foregroundColor(PSColors.textPrimary)
                        .padding(.horizontal, 40) // ~2% of width (1080)
                        .padding(.top, 40) // ~2% of height
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                
                // Render based on output style
                switch outputStyle {
                case .carousel:
                    // Carousel: Show the currently selected card (or first if index is out of bounds)
                    VStack(alignment: .leading, spacing: 20) {
                        // Preview text - show even when items exist (matches CarouselOutputView logic)
                        // Note: In CarouselOutputView, preview only shows if items are empty,
                        // but for sharing we show it if present
                        if let preview = run.preview, !preview.isEmpty {
                            Text(preview)
                                .font(.system(size: 28))
                                .foregroundColor(PSColors.textSecondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        
                        // Carousel item
                        if let items = run.items, !items.isEmpty {
                            let index = min(max(selectedCarouselIndex, 0), items.count - 1)
                            let selectedItem = items[index]
                            VStack(spacing: 16) {
                                // Show selected card with image (use preloaded if available)
                                if let imageUrl = selectedItem.image, !imageUrl.isEmpty {
                                    // Find matching preloaded image by index
                                    if index < preloadedImages.count {
                                        Image(uiImage: preloadedImages[index])
                                            .resizable()
                                            .aspectRatio(contentMode: .fit)
                                            .frame(maxWidth: .infinity)
                                            .frame(maxHeight: 800) // ~42% of height, generous for vertical
                                            .cornerRadius(16)
                                    } else if !preloadedImages.isEmpty {
                                        // Use first preloaded image as fallback
                                        Image(uiImage: preloadedImages[0])
                                            .resizable()
                                            .aspectRatio(contentMode: .fit)
                                            .frame(maxWidth: .infinity)
                                            .frame(maxHeight: 800) // ~42% of height
                                            .cornerRadius(16)
                                    } else {
                                        // Placeholder if image not loaded
                                        RoundedRectangle(cornerRadius: 16)
                                            .fill(PSColors.background)
                                            .frame(maxWidth: .infinity)
                                            .frame(height: 400)
                                            .overlay(
                                                Text("🖼️")
                                                    .font(.system(size: 60))
                                            )
                                    }
                                } else {
                                    // Fallback to icon/emoji
                                    VStack(spacing: 12) {
                                        if let emoji = selectedItem.emoji {
                                            Text(emoji)
                                                .font(.system(size: 80))
                                        } else {
                                            Image(systemName: selectedItem.icon)
                                                .font(.system(size: 60))
                                                .foregroundColor(PSColors.primary)
                                        }
                                    }
                                    .frame(maxWidth: .infinity)
                                    .frame(height: 300)
                                    .background(PSColors.cardBackground)
                                    .cornerRadius(16)
                                }
                                
                                // Card title and subtitle
                                VStack(alignment: .leading, spacing: 8) {
                                    Text(selectedItem.label)
                                        .font(.system(size: 36, weight: .bold))
                                        .foregroundColor(PSColors.textPrimary)
                                    
                                    if let sublabel = selectedItem.sublabel {
                                        Text(sublabel)
                                            .font(.system(size: 24))
                                            .foregroundColor(PSColors.textSecondary)
                                    }
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                            }
                        }
                    }
                    .padding(.horizontal, 40) // ~2% of width
                    .padding(.top, (run.headline != nil && run.headline != "Run completed") ? 30 : 40)
                    
                case .grid:
                    // Grid: Show horizontal cards (2-3 per row)
                    VStack(alignment: .leading, spacing: 20) {
                        // Preview text - show before items (matches GridOutputView)
                        if let preview = run.preview, !preview.isEmpty {
                            Text(preview)
                                .font(.system(size: 28))
                                .foregroundColor(PSColors.textSecondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        
                        // Grid items
                        if let items = run.items, !items.isEmpty {
                            let hasLongText = items.contains { item in
                                (item.label.count > 15) || (item.sublabel?.count ?? 0 > 20)
                            }
                            let columnCount = hasLongText ? 2 : 3
                            
                            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: columnCount), spacing: 20) {
                                ForEach(Array(items.prefix(6).enumerated()), id: \.element.id) { index, item in
                                    VStack(alignment: .leading, spacing: 12) {
                                        // Image if available - match by index
                                        if let imageUrl = item.image, !imageUrl.isEmpty {
                                            if index < preloadedImages.count {
                                                Image(uiImage: preloadedImages[index])
                                                    .resizable()
                                                    .aspectRatio(contentMode: .fit)
                                                    .frame(maxWidth: .infinity)
                                                    .frame(maxHeight: 200)
                                                    .cornerRadius(12)
                                                    .clipped()
                                            } else if let emoji = item.emoji {
                                                Text(emoji)
                                                    .font(.system(size: 48))
                                                    .frame(maxWidth: .infinity, alignment: .leading)
                                            } else {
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
                                        } else if let emoji = item.emoji {
                                            Text(emoji)
                                                .font(.system(size: 48))
                                                .frame(maxWidth: .infinity, alignment: .leading)
                                        } else {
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
                                        
                                        Text(item.label)
                                            .font(.system(size: 20, weight: .semibold))
                                            .foregroundColor(PSColors.textPrimary)
                                            .lineLimit(2)
                                        
                                        if let sublabel = item.sublabel {
                                            Text(sublabel)
                                                .font(.system(size: 16))
                                                .foregroundColor(PSColors.textSecondary)
                                                .lineLimit(2)
                                        }
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding()
                                    .background(PSColors.cardBackground)
                                    .cornerRadius(16)
                                }
                            }
                        }
                    }
                    .padding(.horizontal, 40) // ~2% of width
                    .padding(.top, (run.headline != nil && run.headline != "Run completed") ? 30 : 40)
                    
                case .cards:
                    // Cards: Vertical stacked cards
                    VStack(alignment: .leading, spacing: 20) {
                        // Preview text - show before items (matches CardsOutputView)
                        if let preview = run.preview, !preview.isEmpty {
                            Text(preview)
                                .font(.system(size: 28))
                                .foregroundColor(PSColors.textSecondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        
                        // Stacked cards
                        if let items = run.items, !items.isEmpty {
                            VStack(spacing: 16) {
                                ForEach(Array(items.prefix(4).enumerated()), id: \.element.id) { index, item in
                                    HStack(spacing: 16) {
                                        // Image if available - match by index
                                        if let imageUrl = item.image, !imageUrl.isEmpty {
                                            if index < preloadedImages.count {
                                                Image(uiImage: preloadedImages[index])
                                                    .resizable()
                                                    .aspectRatio(contentMode: .fill)
                                                    .frame(width: 60, height: 60)
                                                    .cornerRadius(12)
                                                    .clipped()
                                            } else if let emoji = item.emoji {
                                                Text(emoji)
                                                    .font(.system(size: 48))
                                            } else {
                                                Image(systemName: item.icon)
                                                    .font(.system(size: 32))
                                                    .foregroundColor(PSColors.primary)
                                            }
                                        } else if let emoji = item.emoji {
                                            Text(emoji)
                                                .font(.system(size: 48))
                                        } else {
                                            Image(systemName: item.icon)
                                                .font(.system(size: 32))
                                                .foregroundColor(PSColors.primary)
                                        }
                                        
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(item.label)
                                                .font(.system(size: 24, weight: .semibold))
                                                .foregroundColor(PSColors.textPrimary)
                                            
                                            if let sublabel = item.sublabel {
                                                Text(sublabel)
                                                    .font(.system(size: 18))
                                                    .foregroundColor(PSColors.textSecondary)
                                            }
                                        }
                                        
                                        Spacer()
                                    }
                                    .padding()
                                    .background(PSColors.cardBackground)
                                    .cornerRadius(16)
                                }
                            }
                        }
                    }
                    .padding(.horizontal, 40) // ~2% of width
                    .padding(.top, (run.headline != nil && run.headline != "Run completed") ? 30 : 40)
                    
                case .stats:
                    // Stats: Big numbers
                    VStack(alignment: .leading, spacing: 20) {
                        // Preview text - show before stats (matches StatsOutputView)
                        if let preview = run.preview, !preview.isEmpty {
                            Text(preview)
                                .font(.system(size: 28))
                                .foregroundColor(PSColors.textSecondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        
                        // Stats grid
                        if let stats = run.stats, !stats.isEmpty {
                            LazyVGrid(columns: [
                                GridItem(.flexible()),
                                GridItem(.flexible())
                            ], spacing: 20) {
                                ForEach(stats.prefix(4)) { stat in
                                    VStack(spacing: 8) {
                                        if let emoji = stat.emoji {
                                            Text(emoji)
                                                .font(.system(size: 40))
                                        }
                                        
                                        Text(stat.value)
                                            .font(.system(size: 48, weight: .bold, design: .rounded))
                                            .foregroundColor(PSColors.textPrimary)
                                        
                                        Text(stat.label)
                                            .font(.system(size: 18))
                                            .foregroundColor(PSColors.textSecondary)
                                    }
                                    .frame(maxWidth: .infinity)
                                    .padding()
                                    .background(PSColors.cardBackground)
                                    .cornerRadius(16)
                                }
                            }
                        }
                    }
                    .padding(.horizontal, 40) // ~2% of width
                    .padding(.top, (run.headline != nil && run.headline != "Run completed") ? 30 : 40)
                    
                case .list:
                    // List: Show list items with icons/emojis
                    VStack(alignment: .leading, spacing: 20) {
                        // Preview text - show before items (matches ListOutputView)
                        if let preview = run.preview, !preview.isEmpty {
                            Text(preview)
                                .font(.system(size: 28))
                                .foregroundColor(PSColors.textSecondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        
                        // List items
                        if let items = run.items, !items.isEmpty {
                            VStack(alignment: .leading, spacing: 16) {
                                ForEach(Array(items.prefix(8).enumerated()), id: \.element.id) { index, item in
                                    HStack(spacing: 16) {
                                        // Image/Icon/Emoji - handle both image URLs and emojis
                                        if let imageValue = item.image {
                                            // Check if it's a valid image URL
                                            if isValidImageURL(imageValue), index < preloadedImages.count {
                                                // Valid URL - use preloaded image
                                                Image(uiImage: preloadedImages[index])
                                                    .resizable()
                                                    .aspectRatio(contentMode: .fill)
                                                    .frame(width: 60, height: 60)
                                                    .cornerRadius(12)
                                                    .clipped()
                                            } else {
                                                // Not a valid URL - treat as emoji/text
                                                Text(imageValue)
                                                    .font(.system(size: 32))
                                                    .frame(width: 60, height: 60)
                                            }
                                        } else if let emoji = item.emoji {
                                            Text(emoji)
                                                .font(.system(size: 32))
                                                .frame(width: 60, height: 60)
                                        } else {
                                            Image(systemName: item.icon)
                                                .font(.system(size: 24))
                                                .foregroundColor(PSColors.primary)
                                                .frame(width: 60, height: 60)
                                        }
                                        
                                        // Content
                                        VStack(alignment: .leading, spacing: 6) {
                                            Text(item.label)
                                                .font(.system(size: 24, weight: .medium))
                                                .foregroundColor(PSColors.textPrimary)
                                                .lineLimit(3)
                                            
                                            if let sublabel = item.sublabel {
                                                Text(sublabel)
                                                    .font(.system(size: 20))
                                                    .foregroundColor(PSColors.textSecondary)
                                                    .lineLimit(2)
                                            }
                                        }
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                    }
                                }
                            }
                        }
                        
                        // Full content fallback if no items
                        if (run.items?.isEmpty ?? true), let fullContent = run.fullContent, !fullContent.isEmpty {
                            Text(fullContent)
                                .font(.system(size: 26))
                                .foregroundColor(PSColors.textPrimary)
                                .lineSpacing(4)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                    .padding(.horizontal, 40)
                    .padding(.top, (run.headline != nil && run.headline != "Run completed") ? 30 : 40)
                    
                case .summary:
                    // Summary: Show headline, key points, and expandable content
                    VStack(alignment: .leading, spacing: 20) {
                        // Preview text (key points summary)
                        if let preview = run.preview, !preview.isEmpty {
                            Text(preview)
                                .font(.system(size: 28))
                                .foregroundColor(PSColors.textSecondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        
                        // Summary items if available
                        if let items = run.items, !items.isEmpty {
                            VStack(alignment: .leading, spacing: 12) {
                                ForEach(Array(items.prefix(5).enumerated()), id: \.element.id) { index, item in
                                    HStack(alignment: .top, spacing: 12) {
                                        // Bullet point
                                        Text("•")
                                            .font(.system(size: 24, weight: .bold))
                                            .foregroundColor(PSColors.primary)
                                        
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(item.label)
                                                .font(.system(size: 22, weight: .medium))
                                                .foregroundColor(PSColors.textPrimary)
                                                .lineLimit(2)
                                            
                                            if let sublabel = item.sublabel {
                                                Text(sublabel)
                                                    .font(.system(size: 20))
                                                    .foregroundColor(PSColors.textSecondary)
                                                    .lineLimit(2)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        
                        // Full content (expandable details)
                        if let fullContent = run.fullContent, !fullContent.isEmpty {
                            Text(fullContent)
                                .font(.system(size: 24))
                                .foregroundColor(PSColors.textPrimary)
                                .lineSpacing(4)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                    .padding(.horizontal, 40)
                    .padding(.top, (run.headline != nil && run.headline != "Run completed") ? 30 : 40)
                    
                case .text:
                    // Text: Show images based on imagePosition setting
                    VStack(alignment: .leading, spacing: 20) {
                        // Images at top (if position is "top" - default)
                        if imagePosition == "top" && !preloadedImages.isEmpty {
                            shareableImageView
                        }
                        
                        // Preview text (short summary)
                        if let preview = run.preview, !preview.isEmpty {
                            Text(preview)
                                .font(.system(size: 28))
                                .foregroundColor(PSColors.textSecondary)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        
                        // Full content (detailed text) - show even if preview exists
                        if let fullContent = run.fullContent, !fullContent.isEmpty {
                            Text(fullContent)
                                .font(.system(size: 26))
                                .foregroundColor(PSColors.textPrimary)
                                .lineSpacing(4)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        
                        // Images at bottom (if position is "bottom")
                        if imagePosition == "bottom" && !preloadedImages.isEmpty {
                            shareableImageView
                        }
                    }
                    .padding(.horizontal, 40)
                    .padding(.top, (run.headline != nil && run.headline != "Run completed") ? 30 : 40)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.bottom, 50)
            .background(PSColors.cardBackground)
            
            // Footer with branding
            VStack(spacing: 12) {
                Image("MascotHead")
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                    .frame(width: 100, height: 100) // Same size as loading screen
                    .foregroundColor(PSColors.primary)
                Text("> PS")
                    .font(.system(size: 24, weight: .bold, design: .monospaced))
                    .foregroundColor(PSColors.primary)
                    .tracking(2) // Same tracking as loading screen
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 40)
            .background(PSColors.background)
        }
        .frame(width: 1080, height: 1920) // 9:16 aspect ratio (native mobile vertical)
        .background(PSColors.background)
    }
    
    /// Reusable image view for text/list/summary styles
    @ViewBuilder
    private var shareableImageView: some View {
        if preloadedImages.count == 1, let firstImage = preloadedImages.first {
            // Single image - large, centered
            Image(uiImage: firstImage)
                .resizable()
                .aspectRatio(contentMode: .fit)
                .frame(maxWidth: .infinity)
                .frame(maxHeight: 600)
                .cornerRadius(16)
        } else if let firstImage = preloadedImages.first {
            // Multiple images - show first prominently
            Image(uiImage: firstImage)
                .resizable()
                .aspectRatio(contentMode: .fit)
                .frame(maxWidth: .infinity)
                .frame(maxHeight: 500)
                .cornerRadius(16)
        }
    }
}

// MARK: - Image Generation Helper

extension View {
    /// Renders the view as a UIImage
    /// Note: Must be called from the main thread
    func renderToImage() -> UIImage? {
        let renderer = ImageRenderer(content: self)
        renderer.scale = 3.0 // High resolution for social media
        return renderer.uiImage
    }
}

// MARK: - Image Pre-loader

/// Helper to pre-load images from URLs for sharing
struct ImagePreloader {
    /// Downloads images from URLs and returns UIImages
    static func loadImages(from urls: [String]) async -> [UIImage] {
        var images: [UIImage] = []
        
        for urlString in urls.prefix(4) {
            guard let url = URL(string: urlString) else { continue }
            
            do {
                let (data, _) = try await URLSession.shared.data(from: url)
                if let image = UIImage(data: data) {
                    images.append(image)
                }
            } catch {
                print("[ImagePreloader] Failed to load image: \(error)")
            }
        }
        
        return images
    }
}
