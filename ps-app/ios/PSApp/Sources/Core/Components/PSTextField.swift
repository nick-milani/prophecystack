import SwiftUI

/// A text field with improved tap targets for better mobile UX
/// Single line, compact style with better hit testing
struct PSTextField: View {
    let placeholder: String
    @Binding var text: String
    var keyboardType: UIKeyboardType = .default
    var textContentType: UITextContentType?
    var autocapitalization: TextInputAutocapitalization = .sentences
    
    @FocusState private var isFocused: Bool
    
    var body: some View {
        TextField(placeholder, text: $text)
            .font(PSTypography.body)
            .foregroundColor(PSColors.textPrimary)
            .keyboardType(keyboardType)
            .textContentType(textContentType)
            .textInputAutocapitalization(autocapitalization)
            .focused($isFocused)
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .background(PSColors.background)
            .cornerRadius(10)
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(isFocused ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
            )
            .contentShape(Rectangle())
            .onTapGesture {
                isFocused = true
            }
    }
}

/// Email-specific text field - single line, compact
struct PSEmailField: View {
    let placeholder: String
    @Binding var text: String
    
    @FocusState private var isFocused: Bool
    
    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "envelope")
                .foregroundColor(PSColors.textTertiary)
                .font(.system(size: 14))
            
            TextField(placeholder, text: $text)
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
                .keyboardType(.emailAddress)
                .textContentType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($isFocused)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(PSColors.background)
        .cornerRadius(10)
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(isFocused ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
        )
        .contentShape(Rectangle())
        .onTapGesture {
            isFocused = true
        }
    }
}

/// Phone-specific text field - single line, compact
struct PSPhoneField: View {
    let placeholder: String
    @Binding var text: String
    
    @FocusState private var isFocused: Bool
    
    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "phone")
                .foregroundColor(PSColors.textTertiary)
                .font(.system(size: 14))
            
            TextField(placeholder, text: $text)
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
                .keyboardType(.phonePad)
                .textContentType(.telephoneNumber)
                .focused($isFocused)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(PSColors.background)
        .cornerRadius(10)
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(isFocused ? PSColors.primary : PSColors.cardBorder, lineWidth: 1)
        )
        .contentShape(Rectangle())
        .onTapGesture {
            isFocused = true
        }
    }
}

/// Secure text field for passwords
struct PSSecureField: View {
    let placeholder: String
    @Binding var text: String
    var textContentType: UITextContentType? = .password
    
    @FocusState private var isFocused: Bool
    @State private var showPassword = false
    
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 12)
                .fill(PSColors.background)
            
            RoundedRectangle(cornerRadius: 12)
                .stroke(isFocused ? PSColors.primary : PSColors.cardBorder, lineWidth: isFocused ? 2 : 1)
            
            HStack {
                Group {
                    if showPassword {
                        TextField(placeholder, text: $text)
                    } else {
                        SecureField(placeholder, text: $text)
                    }
                }
                .font(PSTypography.body)
                .foregroundColor(PSColors.textPrimary)
                .textContentType(textContentType)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($isFocused)
                
                Button(action: { showPassword.toggle() }) {
                    Image(systemName: showPassword ? "eye.slash" : "eye")
                        .foregroundColor(PSColors.textSecondary)
                        .font(.system(size: 18))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
        }
        .frame(minHeight: 52)
        .contentShape(Rectangle())
        .onTapGesture {
            isFocused = true
        }
    }
}

#Preview {
    VStack(spacing: 16) {
        PSTextField(placeholder: "Enter text", text: .constant(""))
        PSEmailField(placeholder: "Email address", text: .constant(""))
        PSPhoneField(placeholder: "Phone number", text: .constant(""))
        PSSecureField(placeholder: "Password", text: .constant(""))
    }
    .padding()
    .background(PSColors.cardBackground)
}
