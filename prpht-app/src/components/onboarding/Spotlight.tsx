'use client';

import { useEffect, useState, useRef } from 'react';
import { useOnboardingStore } from '@/lib/store';

interface SpotlightProps {
  children?: React.ReactNode;
}

/**
 * Spotlight component that dims the entire screen except for a target element.
 * Used during onboarding to draw attention to specific UI elements.
 */
export function Spotlight({ children }: SpotlightProps) {
  const { showSpotlight, spotlightTarget } = useOnboardingStore();
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showSpotlight || !spotlightTarget) {
      setTargetRect(null);
      return;
    }

    const updateRect = () => {
      const element = document.querySelector(`[data-onboarding="${spotlightTarget}"]`);
      if (element) {
        const rect = element.getBoundingClientRect();
        setTargetRect(rect);
      }
    };

    updateRect();
    
    // Update on resize/scroll
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', updateRect, true);
    
    // Poll for changes (element might be rendered dynamically)
    const interval = setInterval(updateRect, 100);

    return () => {
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', updateRect, true);
      clearInterval(interval);
    };
  }, [showSpotlight, spotlightTarget]);

  if (!showSpotlight || !targetRect) {
    return <>{children}</>;
  }

  const padding = 8;
  const borderRadius = 12;

  return (
    <>
      {children}
      <div
        ref={overlayRef}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9998,
          pointerEvents: 'none',
        }}
      >
        {/* Dark overlay with cutout */}
        <svg
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
          }}
        >
          <defs>
            <mask id="spotlight-mask">
              <rect x="0" y="0" width="100%" height="100%" fill="white" />
              <rect
                x={targetRect.left - padding}
                y={targetRect.top - padding}
                width={targetRect.width + padding * 2}
                height={targetRect.height + padding * 2}
                rx={borderRadius}
                fill="black"
              />
            </mask>
          </defs>
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="rgba(0,0,0,0.75)"
            mask="url(#spotlight-mask)"
          />
        </svg>

        {/* Glowing border around target */}
        <div
          style={{
            position: 'absolute',
            left: targetRect.left - padding,
            top: targetRect.top - padding,
            width: targetRect.width + padding * 2,
            height: targetRect.height + padding * 2,
            borderRadius: borderRadius,
            border: '2px solid #00ff41',
            boxShadow: '0 0 20px rgba(0,255,65,0.5), inset 0 0 20px rgba(0,255,65,0.1)',
            animation: 'spotlightPulse 2s ease-in-out infinite',
            pointerEvents: 'none',
          }}
        />
      </div>

      <style>{`
        @keyframes spotlightPulse {
          0%, 100% {
            box-shadow: 0 0 20px rgba(0,255,65,0.5), inset 0 0 20px rgba(0,255,65,0.1);
          }
          50% {
            box-shadow: 0 0 30px rgba(0,255,65,0.7), inset 0 0 30px rgba(0,255,65,0.2);
          }
        }
      `}</style>
    </>
  );
}
