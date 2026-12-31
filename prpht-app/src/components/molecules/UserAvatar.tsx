'use client';

import { useState, useEffect } from 'react';

interface UserAvatarProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

// Cache the profile picture URL to avoid repeated fetches
let cachedProfilePictureUrl: string | null = null;
let cacheTimestamp: number = 0;
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

export function UserAvatar({ size = 36, className, style }: UserAvatarProps) {
  const [profilePictureUrl, setProfilePictureUrl] = useState<string | null>(cachedProfilePictureUrl);
  const [isLoading, setIsLoading] = useState(!cachedProfilePictureUrl);

  useEffect(() => {
    // Check if cache is still valid
    const now = Date.now();
    if (cachedProfilePictureUrl && (now - cacheTimestamp) < CACHE_DURATION) {
      setProfilePictureUrl(cachedProfilePictureUrl);
      setIsLoading(false);
      return;
    }

    // Fetch profile picture
    fetch('/api/user/me')
      .then(res => res.json())
      .then(data => {
        const url = data.user?.profilePictureUrl || null;
        cachedProfilePictureUrl = url;
        cacheTimestamp = Date.now();
        setProfilePictureUrl(url);
      })
      .catch(console.error)
      .finally(() => setIsLoading(false));
  }, []);

  const baseStyle: React.CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
    borderRadius: '50%',
    flexShrink: 0,
    display: 'grid',
    placeItems: 'center',
    fontSize: `${size * 0.4}px`,
    border: '2px solid rgba(0,255,65,0.25)',
    background: '#0a0a0f',
    overflow: 'hidden',
    ...style,
  };

  if (isLoading) {
    return (
      <div className={className} style={baseStyle}>
        <div style={{
          width: '50%',
          height: '50%',
          borderRadius: '50%',
          border: '2px solid rgba(0,255,65,0.2)',
          borderTopColor: '#00ff41',
          animation: 'spin 0.8s linear infinite',
        }} />
      </div>
    );
  }

  if (profilePictureUrl) {
    return (
      <div className={className} style={baseStyle}>
        <img
          src={profilePictureUrl}
          alt="User"
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      </div>
    );
  }

  // Default avatar with emoji
  return (
    <div className={className} style={baseStyle}>
      👤
    </div>
  );
}

// Helper function to invalidate cache (call after profile pic update)
export function invalidateUserAvatarCache() {
  cachedProfilePictureUrl = null;
  cacheTimestamp = 0;
}

