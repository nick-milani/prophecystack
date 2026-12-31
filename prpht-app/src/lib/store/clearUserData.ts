/**
 * User Data Cleanup Utility
 * 
 * Clears user-specific data from localStorage when:
 * - User logs out
 * - A different user logs in on the same browser
 * 
 * This prevents sensitive data leakage between users.
 */

const USER_STORAGE_KEY = 'prpht-current-user';

// List of localStorage keys that contain user-specific data and must be cleared
const USER_SPECIFIC_STORES = [
  'agent-storage',        // Chat history
  'alert-storage',        // Alert acknowledgment state  
  'prpht-organization-storage', // Organization context
  // Note: mascot-storage and onboarding-storage are low-risk UI preferences
];

/**
 * Get the stored user ID from localStorage
 */
export function getStoredUserId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(USER_STORAGE_KEY);
}

/**
 * Set the current user ID in localStorage
 */
export function setStoredUserId(userId: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(USER_STORAGE_KEY, userId);
}

/**
 * Clear all user-specific data from localStorage
 */
export function clearUserSpecificData(): void {
  if (typeof window === 'undefined') return;
  
  console.log('[Security] Clearing user-specific data from localStorage');
  
  USER_SPECIFIC_STORES.forEach(key => {
    localStorage.removeItem(key);
  });
  
  // Also clear the stored user ID
  localStorage.removeItem(USER_STORAGE_KEY);
}

/**
 * Check if we need to clear data due to user change
 * Call this on app initialization with the current user ID
 * 
 * Returns true if data was cleared
 */
export function checkAndClearOnUserChange(currentUserId: string): boolean {
  if (typeof window === 'undefined') return false;
  
  const storedUserId = getStoredUserId();
  
  // If no stored user, just store the current one
  if (!storedUserId) {
    setStoredUserId(currentUserId);
    return false;
  }
  
  // If different user, clear all user-specific data
  if (storedUserId !== currentUserId) {
    console.log('[Security] User changed from', storedUserId, 'to', currentUserId, '- clearing data');
    clearUserSpecificData();
    setStoredUserId(currentUserId);
    return true;
  }
  
  return false;
}

