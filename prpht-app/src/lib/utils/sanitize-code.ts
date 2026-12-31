/**
 * Scrub personal details from code
 * Removes email addresses, API keys, tokens, and personal identifiers
 */

/**
 * Scrub personal details from code string
 * @param code The code to sanitize
 * @returns Sanitized code with personal details replaced with placeholders
 */
export function scrubPersonalDetails(code: string): string {
  let sanitized = code;

  // Email addresses - replace with placeholder
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  sanitized = sanitized.replace(emailRegex, (match) => {
    // Keep domain structure but replace username
    const parts = match.split('@');
    return `user@${parts[1]}`;
  });

  // API keys and tokens (common patterns)
  // Bearer tokens
  sanitized = sanitized.replace(/Bearer\s+[a-zA-Z0-9\-_]{20,}/gi, 'Bearer YOUR_API_KEY');
  // API keys in quotes
  sanitized = sanitized.replace(/["'](?:api[_-]?key|token|secret|apikey)["']\s*:\s*["'][^"']{20,}["']/gi, (match) => {
    const keyMatch = match.match(/(["'][^"']+["'])/);
    if (keyMatch) {
      return match.replace(keyMatch[0], '"YOUR_API_KEY"');
    }
    return match;
  });
  // API keys as variables (sk_, pk_, whsec_, etc.)
  sanitized = sanitized.replace(/(sk_|pk_|whsec_|ghp_|gho_|ghu_|ghs_|ghr_)[a-zA-Z0-9]{20,}/g, '$1YOUR_KEY_HERE');

  // Personal names (common patterns in code - be conservative)
  // Only replace obvious personal identifiers in strings
  sanitized = sanitized.replace(/["']([A-Z][a-z]+\s+[A-Z][a-z]+)["']/g, '"John Doe"'); // Full names in quotes

  // Phone numbers
  sanitized = sanitized.replace(/(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, '+1-XXX-XXX-XXXX');

  // Credit card numbers (basic pattern)
  sanitized = sanitized.replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, 'XXXX-XXXX-XXXX-XXXX');

  // AWS keys
  sanitized = sanitized.replace(/AKIA[0-9A-Z]{16}/g, 'AKIAXXXXXXXXXXXXXXXX');
  sanitized = sanitized.replace(/(aws[_-]?access[_-]?key[_-]?id|aws[_-]?secret[_-]?access[_-]?key)\s*[=:]\s*["']?[a-zA-Z0-9+/=]{20,}["']?/gi, '$1=YOUR_AWS_KEY');

  // JWT tokens
  sanitized = sanitized.replace(/eyJ[A-Za-z0-9-_=]+\.eyJ[A-Za-z0-9-_=]+\.?[A-Za-z0-9-_.+/=]*/g, 'YOUR_JWT_TOKEN');

  // OAuth tokens
  sanitized = sanitized.replace(/oauth[_-]?token["']?\s*[=:]\s*["']?[a-zA-Z0-9\-_]{20,}["']?/gi, 'oauth_token="YOUR_OAUTH_TOKEN"');

  return sanitized;
}
