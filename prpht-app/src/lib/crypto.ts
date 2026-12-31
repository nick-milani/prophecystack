/**
 * Credential Encryption Utilities
 * 
 * Uses AES-256-GCM for encrypting sensitive credentials.
 * Master key should be stored in environment variable.
 * 
 * Security notes:
 * - Never log decrypted credentials
 * - Master key rotation requires re-encrypting all credentials
 * - For production, consider using HashiCorp Vault or AWS Secrets Manager
 */

import crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;
const SALT_LENGTH = 32;

/**
 * Get the master encryption key from environment
 * Falls back to a derived key for development
 */
function getMasterKey(): Buffer {
  const envKey = process.env.CREDENTIAL_ENCRYPTION_KEY;
  
  if (envKey && envKey.length > 10) {
    // If key is provided, ensure it's 32 bytes
    try {
      const keyBuffer = Buffer.from(envKey, 'base64');
      if (keyBuffer.length === 32) {
        return keyBuffer;
      }
      // Key provided but wrong length - log warning and fall through to dev fallback
      console.warn('CREDENTIAL_ENCRYPTION_KEY is not 32 bytes, using development fallback');
    } catch {
      console.warn('CREDENTIAL_ENCRYPTION_KEY is not valid base64, using development fallback');
    }
  }
  
  // Development fallback - derive key from a seed
  // WARNING: Not secure for production!
  // In production, try to use NEXTAUTH_SECRET as fallback if CREDENTIAL_ENCRYPTION_KEY is not set
  // This allows the app to work, but it's not ideal for security
  const fallbackSeed = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!fallbackSeed) {
    throw new Error('CREDENTIAL_ENCRYPTION_KEY must be set in production (32 bytes, base64 encoded). Generate with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))". Alternatively, NEXTAUTH_SECRET or AUTH_SECRET can be used as a fallback.');
  }
  
  if (process.env.NODE_ENV === 'production') {
    console.warn('⚠️  CREDENTIAL_ENCRYPTION_KEY not set in production. Using NEXTAUTH_SECRET as fallback. This is not ideal for security - please set CREDENTIAL_ENCRYPTION_KEY for better security.');
  }
  
  return crypto.scryptSync(fallbackSeed, 'prpht-salt', 32);
}

/**
 * Encrypt a credential value
 * Returns a base64-encoded string containing: salt + iv + authTag + ciphertext
 */
export function encryptCredential(plaintext: string): string {
  const masterKey = getMasterKey();
  
  // Generate random salt and IV
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  
  // Derive a unique key for this credential using the salt
  const derivedKey = crypto.scryptSync(masterKey, salt, 32);
  
  // Encrypt
  const cipher = crypto.createCipheriv(ALGORITHM, derivedKey, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  
  const authTag = cipher.getAuthTag();
  
  // Combine: salt + iv + authTag + ciphertext
  const combined = Buffer.concat([salt, iv, authTag, encrypted]);
  
  return combined.toString('base64');
}

/**
 * Decrypt a credential value
 * Expects base64-encoded string from encryptCredential()
 */
export function decryptCredential(encryptedBase64: string): string {
  const masterKey = getMasterKey();
  
  const combined = Buffer.from(encryptedBase64, 'base64');
  
  // Extract components
  const salt = combined.subarray(0, SALT_LENGTH);
  const iv = combined.subarray(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const authTag = combined.subarray(SALT_LENGTH + IV_LENGTH, SALT_LENGTH + IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = combined.subarray(SALT_LENGTH + IV_LENGTH + AUTH_TAG_LENGTH);
  
  // Derive the same key using the salt
  const derivedKey = crypto.scryptSync(masterKey, salt, 32);
  
  // Decrypt
  const decipher = crypto.createDecipheriv(ALGORITHM, derivedKey, iv);
  decipher.setAuthTag(authTag);
  
  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  
  return decrypted.toString('utf8');
}

/**
 * Mask a credential for display (e.g., "sk_live_••••••4242")
 */
export function maskCredential(credential: string): string {
  if (credential.length <= 8) {
    return '••••••••';
  }
  
  const prefix = credential.substring(0, 7);
  const suffix = credential.substring(credential.length - 4);
  
  return `${prefix}••••••${suffix}`;
}

/**
 * Generate a new master encryption key
 * Use this to create a key for CREDENTIAL_ENCRYPTION_KEY env var
 */
export function generateMasterKey(): string {
  return crypto.randomBytes(32).toString('base64');
}

/**
 * Validate that a string looks like an encrypted credential
 */
export function isEncryptedCredential(value: string): boolean {
  try {
    const decoded = Buffer.from(value, 'base64');
    // Minimum size: salt + iv + authTag + at least 1 byte of ciphertext
    return decoded.length >= SALT_LENGTH + IV_LENGTH + AUTH_TAG_LENGTH + 1;
  } catch {
    return false;
  }
}
