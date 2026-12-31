import Foundation
import Security

/// Keychain helper for secure token storage
class KeychainHelper {
    static let shared = KeychainHelper()
    
    private let service = "ai.prophecystack.PSApp"
    
    private enum Keys {
        static let accessToken = "accessToken"
        static let refreshToken = "refreshToken"
        static let userId = "userId"
        static let userEmail = "userEmail"
    }
    
    private init() {}
    
    // MARK: - Token Management
    
    var accessToken: String? {
        get { getString(Keys.accessToken) }
        set { 
            if let value = newValue {
                setString(value, for: Keys.accessToken)
            } else {
                delete(Keys.accessToken)
            }
        }
    }
    
    var refreshToken: String? {
        get { getString(Keys.refreshToken) }
        set {
            if let value = newValue {
                setString(value, for: Keys.refreshToken)
            } else {
                delete(Keys.refreshToken)
            }
        }
    }
    
    var userId: String? {
        get { getString(Keys.userId) }
        set {
            if let value = newValue {
                setString(value, for: Keys.userId)
            } else {
                delete(Keys.userId)
            }
        }
    }
    
    var userEmail: String? {
        get { getString(Keys.userEmail) }
        set {
            if let value = newValue {
                setString(value, for: Keys.userEmail)
            } else {
                delete(Keys.userEmail)
            }
        }
    }
    
    func clearAll() {
        accessToken = nil
        refreshToken = nil
        userId = nil
        userEmail = nil
    }
    
    // MARK: - Generic Keychain Operations
    
    private func setString(_ value: String, for key: String) {
        guard let data = value.data(using: .utf8) else { return }
        
        // Delete existing item first
        delete(key)
        
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock
        ]
        
        SecItemAdd(query as CFDictionary, nil)
    }
    
    private func getString(_ key: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        
        guard status == errSecSuccess,
              let data = result as? Data,
              let string = String(data: data, encoding: .utf8) else {
            return nil
        }
        
        return string
    }
    
    private func delete(_ key: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]
        
        SecItemDelete(query as CFDictionary)
    }
}

