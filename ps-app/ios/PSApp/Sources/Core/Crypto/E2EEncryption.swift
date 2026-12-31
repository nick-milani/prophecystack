import Foundation
import CryptoKit

/// End-to-end encryption manager using Curve25519 for key exchange
/// Messages are encrypted using AES-GCM with ephemeral keys derived via X25519 ECDH
class E2EEncryption {
    static let shared = E2EEncryption()
    
    private let keychain = KeychainHelper.shared
    private let keychainKey = "e2e_private_key"
    
    private init() {}
    
    // MARK: - Key Management
    
    /// Generate or retrieve the user's private key
    func getOrCreatePrivateKey() -> Curve25519.KeyAgreement.PrivateKey {
        // Try to load existing key
        if let storedKeyData = keychain.getData(forKey: keychainKey),
           let privateKey = try? Curve25519.KeyAgreement.PrivateKey(rawRepresentation: storedKeyData) {
            return privateKey
        }
        
        // Generate new key
        let privateKey = Curve25519.KeyAgreement.PrivateKey()
        keychain.save(data: privateKey.rawRepresentation, forKey: keychainKey)
        
        return privateKey
    }
    
    /// Get the public key as Base64 string for sharing
    func getPublicKey() -> String? {
        let privateKey = getOrCreatePrivateKey()
        return privateKey.publicKey.rawRepresentation.base64EncodedString()
    }
    
    /// Register public key with server
    func registerKeyWithServer() async -> Bool {
        guard let publicKey = getPublicKey(),
              let accessToken = keychain.accessToken else {
            return false
        }
        
        do {
            _ = try await APIClient.shared.registerEncryptionKey(publicKey: publicKey, accessToken: accessToken)
            return true
        } catch {
            print("[E2E] Failed to register key: \(error)")
            return false
        }
    }
    
    // MARK: - Encryption
    
    /// Encrypt a message for a recipient using their public key
    /// Uses X25519 ECDH for key agreement + AES-GCM for encryption
    func encrypt(_ plaintext: String, recipientPublicKey: String) -> String? {
        guard let recipientKeyData = Data(base64Encoded: recipientPublicKey),
              let recipientPublicKeyObj = try? Curve25519.KeyAgreement.PublicKey(rawRepresentation: recipientKeyData),
              let plaintextData = plaintext.data(using: .utf8) else {
            return nil
        }
        
        do {
            // Generate ephemeral key pair for this message
            let ephemeralPrivateKey = Curve25519.KeyAgreement.PrivateKey()
            let ephemeralPublicKey = ephemeralPrivateKey.publicKey
            
            // Perform ECDH key agreement
            let sharedSecret = try ephemeralPrivateKey.sharedSecretFromKeyAgreement(with: recipientPublicKeyObj)
            
            // Derive symmetric key using HKDF
            let symmetricKey = sharedSecret.hkdfDerivedSymmetricKey(
                using: SHA256.self,
                salt: "ProphecyStack-E2E".data(using: .utf8)!,
                sharedInfo: Data(),
                outputByteCount: 32
            )
            
            // Encrypt with AES-GCM
            let sealedBox = try AES.GCM.seal(plaintextData, using: symmetricKey)
            
            // Combine ephemeral public key + nonce + ciphertext + tag
            var combined = Data()
            combined.append(ephemeralPublicKey.rawRepresentation) // 32 bytes
            combined.append(contentsOf: sealedBox.nonce) // 12 bytes
            combined.append(sealedBox.ciphertext)
            combined.append(sealedBox.tag) // 16 bytes
            
            return combined.base64EncodedString()
        } catch {
            print("[E2E] Encryption failed: \(error)")
            return nil
        }
    }
    
    /// Decrypt a message using our private key
    func decrypt(_ ciphertext: String) -> String? {
        guard let combinedData = Data(base64Encoded: ciphertext),
              combinedData.count > 60 else { // 32 (pubkey) + 12 (nonce) + 16 (tag) + data
            return nil
        }
        
        do {
            let privateKey = getOrCreatePrivateKey()
            
            // Extract components
            let ephemeralPublicKeyData = combinedData.prefix(32)
            let nonceData = combinedData.subdata(in: 32..<44)
            let ciphertextWithTag = combinedData.subdata(in: 44..<combinedData.count)
            
            guard let ephemeralPublicKey = try? Curve25519.KeyAgreement.PublicKey(rawRepresentation: ephemeralPublicKeyData) else {
                return nil
            }
            
            // Perform ECDH key agreement
            let sharedSecret = try privateKey.sharedSecretFromKeyAgreement(with: ephemeralPublicKey)
            
            // Derive symmetric key using same HKDF parameters
            let symmetricKey = sharedSecret.hkdfDerivedSymmetricKey(
                using: SHA256.self,
                salt: "ProphecyStack-E2E".data(using: .utf8)!,
                sharedInfo: Data(),
                outputByteCount: 32
            )
            
            // Decrypt with AES-GCM
            let nonce = try AES.GCM.Nonce(data: nonceData)
            let sealedBox = try AES.GCM.SealedBox(nonce: nonce, ciphertext: ciphertextWithTag.dropLast(16), tag: ciphertextWithTag.suffix(16))
            
            let decryptedData = try AES.GCM.open(sealedBox, using: symmetricKey)
            
            return String(data: decryptedData, encoding: .utf8)
        } catch {
            print("[E2E] Decryption failed: \(error)")
            return nil
        }
    }
}

// MARK: - KeychainHelper Extension for Data

extension KeychainHelper {
    func save(data: Data, forKey key: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: key,
            kSecValueData as String: data
        ]
        
        SecItemDelete(query as CFDictionary)
        SecItemAdd(query as CFDictionary, nil)
    }
    
    func getData(forKey key: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        
        if status == errSecSuccess {
            return result as? Data
        }
        return nil
    }
}
