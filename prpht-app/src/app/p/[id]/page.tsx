'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

interface ShareData {
  id: string;
  name: string;
  description: string;
  icon?: string;
  sfSymbol: string;
  sharedBy: string;
  usageCount: number;
  templateId?: string;
  templateName?: string;
  requiresSetup: boolean;
}

export default function SharePage() {
  const params = useParams();
  const shareId = params.id as string;
  const [share, setShare] = useState<ShareData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchShare();
  }, [shareId]);

  async function fetchShare() {
    try {
      const res = await fetch(`/api/mobile/share/${shareId}`);
      if (!res.ok) {
        if (res.status === 404) {
          setError('This share link is no longer available.');
        } else if (res.status === 410) {
          setError('This share link has expired.');
        } else {
          setError('Something went wrong.');
        }
        return;
      }
      const data = await res.json();
      setShare(data);
    } catch {
      setError('Failed to load share.');
    } finally {
      setIsLoading(false);
    }
  }

  function openInApp() {
    // Try to open in the iOS app using custom URL scheme
    const appUrl = `psapp://share/${shareId}`;
    const appStoreUrl = 'https://apps.apple.com/app/prophecystack/id123456789'; // TODO: Update with real App Store ID
    
    // Try to open the app
    window.location.href = appUrl;
    
    // If app doesn't open after 1.5 seconds, redirect to App Store
    setTimeout(() => {
      window.location.href = appStoreUrl;
    }, 1500);
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="animate-pulse text-[#39FF14] text-xl">Loading...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-black flex flex-col items-center justify-center p-6">
        <div className="text-6xl mb-4">😢</div>
        <h1 className="text-white text-2xl font-bold mb-2">Oops!</h1>
        <p className="text-gray-400 text-center">{error}</p>
      </div>
    );
  }

  if (!share) {
    return null;
  }

  // Get emoji icon - prefer the icon field, fall back to sf symbol mapping
  const getEmoji = (): string => {
    if (share.icon) return share.icon;
    
    const map: Record<string, string> = {
      'message.fill': '💬',
      'gift.fill': '🎂',
      'envelope.fill': '✉️',
      'cloud.sun.fill': '☀️',
      'creditcard.fill': '💳',
      'eye.fill': '👁️',
      'chart.line.uptrend.xyaxis': '📈',
      'music.note': '🎵',
      'wand.and.stars': '🔮',
    };
    return map[share.sfSymbol] || '🔮';
  };

  return (
    <div className="min-h-screen bg-black flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-center p-6 pt-12">
        <span className="text-[#39FF14] font-mono font-bold text-2xl">&gt; PS</span>
      </div>

      {/* Share Card */}
      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="bg-[#111] border border-[#333] rounded-2xl p-8 max-w-sm w-full">
          {/* Icon */}
          <div className="text-6xl mb-6 text-center">
            {getEmoji()}
          </div>

          {/* Title */}
          <h1 className="text-white text-2xl font-bold text-center mb-2">
            {share.name}
          </h1>

          {/* Description */}
          <p className="text-gray-400 text-center mb-6">
            {share.description}
          </p>

          {/* Shared by */}
          <div className="flex items-center justify-center gap-2 mb-4 text-sm text-gray-500">
            <span>Shared by</span>
            <span className="text-[#39FF14]">@{share.sharedBy}</span>
          </div>

          {/* Stats */}
          {share.usageCount > 0 && (
            <div className="text-center text-sm text-gray-500 mb-4">
              {share.usageCount} {share.usageCount === 1 ? 'person has' : 'people have'} set this up
            </div>
          )}

          {/* Setup note */}
          <div className="bg-[#1a1a1a] rounded-lg p-3 mb-6 text-center">
            <p className="text-gray-400 text-sm">
              ✨ You&apos;ll customize it with your own details
            </p>
          </div>

          {/* CTA Button */}
          <button
            onClick={openInApp}
            className="w-full bg-[#39FF14] text-black font-bold py-4 px-6 rounded-xl text-lg hover:bg-[#2ee00f] transition-colors"
          >
            Set Up My Version
          </button>

          <p className="text-center text-gray-600 text-xs mt-4">
            Opens in ProphecyStack app
          </p>
        </div>
      </div>

      {/* Footer */}
      <div className="p-6 text-center">
        <p className="text-gray-600 text-sm">
          Don&apos;t have the app?{' '}
          <a 
            href="https://apps.apple.com/app/prophecystack/id123456789" 
            className="text-[#39FF14] hover:underline"
          >
            Download free
          </a>
        </p>
      </div>
    </div>
  );
}

