import SwiftUI

/// Interactive star rating view with half-star support
/// Allows ratings from 1-5 in 0.5 increments
struct StarRatingView: View {
    @Binding var rating: Double
    let maxRating: Int = 5
    let starSize: CGFloat
    let spacing: CGFloat
    let isEditable: Bool
    let onRatingChanged: ((Double) -> Void)?
    
    init(
        rating: Binding<Double>,
        starSize: CGFloat = 28,
        spacing: CGFloat = 4,
        isEditable: Bool = true,
        onRatingChanged: ((Double) -> Void)? = nil
    ) {
        self._rating = rating
        self.starSize = starSize
        self.spacing = spacing
        self.isEditable = isEditable
        self.onRatingChanged = onRatingChanged
    }
    
    var body: some View {
        HStack(spacing: spacing) {
            ForEach(1...maxRating, id: \.self) { index in
                starImage(for: index)
                    .font(.system(size: starSize))
                    .foregroundColor(starColor(for: index))
                    .onTapGesture(coordinateSpace: .local) { location in
                        guard isEditable else { return }
                        handleTap(starIndex: index, location: location)
                    }
            }
        }
        .gesture(
            isEditable ? 
            DragGesture(minimumDistance: 0)
                .onChanged { value in
                    handleDrag(location: value.location)
                }
            : nil
        )
    }
    
    private func starImage(for index: Int) -> some View {
        let fillAmount = fillAmount(for: index)
        
        return ZStack {
            // Empty star background
            Image(systemName: "star")
                .foregroundColor(PSColors.textTertiary.opacity(0.3))
            
            // Filled portion
            if fillAmount > 0 {
                if fillAmount >= 1 {
                    // Full star
                    Image(systemName: "star.fill")
                } else {
                    // Half star
                    Image(systemName: "star.leadinghalf.filled")
                }
            }
        }
    }
    
    private func fillAmount(for index: Int) -> Double {
        let diff = rating - Double(index - 1)
        if diff >= 1 {
            return 1
        } else if diff >= 0.5 {
            return 0.5
        } else {
            return 0
        }
    }
    
    private func starColor(for index: Int) -> Color {
        let fillAmount = fillAmount(for: index)
        if fillAmount > 0 {
            return .yellow
        }
        return PSColors.textTertiary.opacity(0.3)
    }
    
    private func handleTap(starIndex: Int, location: CGPoint) {
        // Determine if tap was on left half (half star) or right half (full star)
        let isLeftHalf = location.x < starSize / 2
        let newRating = isLeftHalf ? Double(starIndex) - 0.5 : Double(starIndex)
        
        // Minimum rating is 1
        let clampedRating = max(1, min(Double(maxRating), newRating))
        
        withAnimation(.easeInOut(duration: 0.15)) {
            rating = clampedRating
        }
        onRatingChanged?(clampedRating)
    }
    
    private func handleDrag(location: CGPoint) {
        let totalWidth = (starSize + spacing) * CGFloat(maxRating) - spacing
        let normalizedX = location.x / totalWidth
        
        // Calculate rating from position
        let rawRating = normalizedX * Double(maxRating)
        
        // Round to nearest 0.5
        let roundedRating = (rawRating * 2).rounded() / 2
        
        // Clamp between 1 and maxRating
        let clampedRating = max(1, min(Double(maxRating), roundedRating))
        
        if clampedRating != rating {
            withAnimation(.easeInOut(duration: 0.1)) {
                rating = clampedRating
            }
            onRatingChanged?(clampedRating)
        }
    }
}

/// Display-only star rating (for showing averages)
struct StarRatingDisplay: View {
    let rating: Double?
    let maxRating: Int = 5
    let starSize: CGFloat
    let showNumeric: Bool
    let ratingCount: Int?
    let showNoRating: Bool
    
    init(
        rating: Double?,
        starSize: CGFloat = 14,
        showNumeric: Bool = true,
        ratingCount: Int? = nil,
        showNoRating: Bool = true
    ) {
        self.rating = rating
        self.starSize = starSize
        self.showNumeric = showNumeric
        self.ratingCount = ratingCount
        self.showNoRating = showNoRating
    }
    
    private var hasRating: Bool {
        if let rating = rating, let count = ratingCount {
            return rating > 0 && count > 0
        }
        return false
    }
    
    var body: some View {
        if hasRating, let rating = rating {
            HStack(spacing: 2) {
                ForEach(1...maxRating, id: \.self) { index in
                    starImage(for: index, rating: rating)
                        .font(.system(size: starSize))
                }
                
                if showNumeric {
                    Text(String(format: "%.1f", rating))
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    if let count = ratingCount, count > 0 {
                        Text("(\(count))")
                            .font(PSTypography.caption)
                            .foregroundColor(PSColors.textTertiary)
                    }
                }
            }
        } else if showNoRating {
            HStack(spacing: 2) {
                Image(systemName: "star")
                    .font(.system(size: starSize))
                    .foregroundColor(PSColors.textTertiary.opacity(0.4))
                Text("No rating")
                    .font(PSTypography.caption)
                    .foregroundColor(PSColors.textTertiary.opacity(0.7))
            }
        }
    }
    
    private func starImage(for index: Int, rating: Double) -> some View {
        let fillAmount = fillAmount(for: index, rating: rating)
        
        if fillAmount >= 1 {
            return Image(systemName: "star.fill")
                .foregroundColor(.yellow)
        } else if fillAmount >= 0.5 {
            return Image(systemName: "star.leadinghalf.filled")
                .foregroundColor(.yellow)
        } else {
            return Image(systemName: "star")
                .foregroundColor(PSColors.textTertiary.opacity(0.3))
        }
    }
    
    private func fillAmount(for index: Int, rating: Double) -> Double {
        let diff = rating - Double(index - 1)
        if diff >= 1 {
            return 1
        } else if diff >= 0.5 {
            return 0.5
        } else {
            return 0
        }
    }
}

/// Modal sheet for rating a template
struct RateTemplateSheet: View {
    let templateName: String
    let templateId: String
    let currentRating: Double?
    let onSubmit: (Double, String?) -> Void
    let onDismiss: () -> Void
    
    @State private var rating: Double
    @State private var review: String = ""
    @State private var isSubmitting = false
    
    init(
        templateName: String,
        templateId: String,
        currentRating: Double? = nil,
        onSubmit: @escaping (Double, String?) -> Void,
        onDismiss: @escaping () -> Void
    ) {
        self.templateName = templateName
        self.templateId = templateId
        self.currentRating = currentRating
        self.onSubmit = onSubmit
        self.onDismiss = onDismiss
        self._rating = State(initialValue: currentRating ?? 0)
    }
    
    var body: some View {
        NavigationStack {
            VStack(spacing: 24) {
                // Template name
                Text(templateName)
                    .font(PSTypography.headline)
                    .foregroundColor(PSColors.textPrimary)
                    .multilineTextAlignment(.center)
                
                // Star rating
                VStack(spacing: 8) {
                    StarRatingView(
                        rating: $rating,
                        starSize: 44,
                        spacing: 8
                    )
                    
                    if rating > 0 {
                        Text(ratingDescription)
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textSecondary)
                    } else {
                        Text("Tap a star to rate")
                            .font(PSTypography.body)
                            .foregroundColor(PSColors.textTertiary)
                    }
                }
                
                // Optional review
                VStack(alignment: .leading, spacing: 8) {
                    Text("Write a review (optional)")
                        .font(PSTypography.caption)
                        .foregroundColor(PSColors.textSecondary)
                    
                    TextEditor(text: $review)
                        .font(PSTypography.body)
                        .frame(height: 100)
                        .padding(12)
                        .background(PSColors.cardBackground)
                        .cornerRadius(12)
                        .overlay(
                            RoundedRectangle(cornerRadius: 12)
                                .stroke(PSColors.cardBorder, lineWidth: 1)
                        )
                }
                
                Spacer()
                
                // Submit button
                Button(action: submitRating) {
                    HStack {
                        if isSubmitting {
                            ProgressView()
                                .tint(PSColors.onPrimary)
                        } else {
                            Text(currentRating != nil ? "Update Rating" : "Submit Rating")
                        }
                    }
                    .font(PSTypography.button)
                    .foregroundColor(PSColors.onPrimary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 16)
                    .background(rating > 0 ? PSColors.primary : PSColors.textTertiary)
                    .cornerRadius(12)
                }
                .disabled(rating == 0 || isSubmitting)
            }
            .padding(24)
            .background(PSColors.background)
            .navigationTitle(currentRating != nil ? "Update Rating" : "Rate Template")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        onDismiss()
                    }
                    .foregroundColor(PSColors.textSecondary)
                }
            }
        }
    }
    
    private var ratingDescription: String {
        switch rating {
        case 5: return "Amazing! 🤩"
        case 4.5: return "Excellent!"
        case 4: return "Great!"
        case 3.5: return "Pretty good"
        case 3: return "It's okay"
        case 2.5: return "Could be better"
        case 2: return "Not great"
        case 1.5: return "Disappointing"
        case 1: return "Terrible 😕"
        default: return ""
        }
    }
    
    private func submitRating() {
        isSubmitting = true
        onSubmit(rating, review.isEmpty ? nil : review)
    }
}

#Preview {
    VStack(spacing: 40) {
        // Interactive rating
        StarRatingView(
            rating: .constant(3.5),
            starSize: 32
        )
        
        // Display rating with count
        StarRatingDisplay(
            rating: 4.2,
            ratingCount: 128
        )
        
        // Large display without numeric
        StarRatingDisplay(
            rating: 3.5,
            starSize: 24,
            showNumeric: false,
            ratingCount: 50
        )
        
        // No rating yet
        StarRatingDisplay(
            rating: nil,
            ratingCount: 0
        )
        
        // No rating (hidden)
        StarRatingDisplay(
            rating: nil,
            ratingCount: 0,
            showNoRating: false
        )
    }
    .padding()
    .background(PSColors.background)
}
