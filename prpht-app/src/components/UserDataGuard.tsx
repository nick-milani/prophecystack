'use client';

import { useEffect, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { checkAndClearOnUserChange } from '@/lib/store/clearUserData';

/**
 * UserDataGuard
 * 
 * This component monitors the current user session and clears
 * user-specific localStorage data when a different user logs in.
 * 
 * This prevents data leakage between users on the same browser.
 */
export function UserDataGuard() {
  const { data: session, status } = useSession();
  const lastCheckedUserId = useRef<string | null>(null);

  useEffect(() => {
    // Only check when we have an authenticated session
    if (status !== 'authenticated' || !session?.user?.id) {
      return;
    }

    const userId = session.user.id;
    
    // Avoid checking multiple times for the same user
    if (lastCheckedUserId.current === userId) {
      return;
    }
    
    lastCheckedUserId.current = userId;
    
    // Check if user changed and clear data if needed
    const wasCleared = checkAndClearOnUserChange(userId);
    
    if (wasCleared) {
      // Reload the page to ensure stores are reinitialized with fresh state
      window.location.reload();
    }
  }, [session, status]);

  // This component doesn't render anything
  return null;
}

