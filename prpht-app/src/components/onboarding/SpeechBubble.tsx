'use client';

import { useOnboardingStore, useMascotStore } from '@/lib/store';

/**
 * Speech bubble that appears above/beside the mascot widget during onboarding.
 * Shows contextual messages to guide the user.
 */
export function SpeechBubble() {
  const { speechBubble, hideSpeechBubble, nextStep } = useOnboardingStore();
  const { position } = useMascotStore();

  if (!speechBubble?.visible || !speechBubble.text) {
    return null;
  }

  const bubblePosition = speechBubble.position || 'right';
  
  // Calculate position based on mascot widget position
  const mascotLeft = position.left ?? 32;
  const mascotTop = position.top ?? (typeof window !== 'undefined' ? window.innerHeight - 32 - 64 : 500);

  // Position the bubble relative to the mascot
  const getBubbleStyle = (): React.CSSProperties => {
    const base: React.CSSProperties = {
      position: 'fixed',
      zIndex: 901,
      maxWidth: '300px',
      padding: '1rem',
      background: 'rgba(10,10,16,0.95)',
      border: '1px solid rgba(0,255,65,0.4)',
      borderRadius: '12px',
      boxShadow: '0 4px 20px rgba(0,0,0,0.4), 0 0 20px rgba(0,255,65,0.15)',
      animation: 'bubbleFadeIn 0.3s ease',
    };

    switch (bubblePosition) {
      case 'right':
        return {
          ...base,
          left: mascotLeft + 80,
          top: mascotTop,
        };
      case 'left':
        return {
          ...base,
          right: `calc(100vw - ${mascotLeft}px + 16px)`,
          top: mascotTop,
        };
      case 'top':
        return {
          ...base,
          left: mascotLeft - 100,
          bottom: `calc(100vh - ${mascotTop}px + 16px)`,
        };
      case 'bottom':
        return {
          ...base,
          left: mascotLeft - 100,
          top: mascotTop + 80,
        };
      default:
        return base;
    }
  };

  // Arrow pointing to mascot
  const getArrowStyle = (): React.CSSProperties => {
    const base: React.CSSProperties = {
      position: 'absolute',
      width: 0,
      height: 0,
    };

    switch (bubblePosition) {
      case 'right':
        return {
          ...base,
          left: '-8px',
          top: '20px',
          borderTop: '8px solid transparent',
          borderBottom: '8px solid transparent',
          borderRight: '8px solid rgba(0,255,65,0.4)',
        };
      case 'left':
        return {
          ...base,
          right: '-8px',
          top: '20px',
          borderTop: '8px solid transparent',
          borderBottom: '8px solid transparent',
          borderLeft: '8px solid rgba(0,255,65,0.4)',
        };
      case 'top':
        return {
          ...base,
          left: '50%',
          bottom: '-8px',
          transform: 'translateX(-50%)',
          borderLeft: '8px solid transparent',
          borderRight: '8px solid transparent',
          borderTop: '8px solid rgba(0,255,65,0.4)',
        };
      case 'bottom':
        return {
          ...base,
          left: '50%',
          top: '-8px',
          transform: 'translateX(-50%)',
          borderLeft: '8px solid transparent',
          borderRight: '8px solid transparent',
          borderBottom: '8px solid rgba(0,255,65,0.4)',
        };
      default:
        return base;
    }
  };

  return (
    <>
      <div style={getBubbleStyle()}>
        {/* Arrow */}
        <div style={getArrowStyle()} />
        
        {/* Content */}
        <p style={{ 
          color: '#f2f2ff', 
          fontSize: '0.9rem', 
          lineHeight: 1.5,
          margin: 0,
        }}>
          {speechBubble.text}
        </p>
        
        {/* Action buttons */}
        <div style={{ 
          display: 'flex', 
          gap: '0.5rem', 
          marginTop: '0.75rem',
          justifyContent: 'flex-end',
        }}>
          <button
            onClick={() => {
              hideSpeechBubble();
            }}
            style={{
              padding: '0.35rem 0.75rem',
              fontSize: '0.8rem',
              background: 'transparent',
              border: '1px solid rgba(255,255,255,0.2)',
              color: '#9a9ab5',
              borderRadius: '6px',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.4)';
              e.currentTarget.style.color = '#f2f2ff';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
              e.currentTarget.style.color = '#9a9ab5';
            }}
          >
            Got it
          </button>
          <button
            onClick={() => {
              hideSpeechBubble();
              nextStep();
            }}
            style={{
              padding: '0.35rem 0.75rem',
              fontSize: '0.8rem',
              background: 'rgba(0,255,65,0.15)',
              border: '1px solid rgba(0,255,65,0.4)',
              color: '#00ff41',
              borderRadius: '6px',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(0,255,65,0.25)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
            }}
          >
            Next →
          </button>
        </div>
      </div>

      <style>{`
        @keyframes bubbleFadeIn {
          from {
            opacity: 0;
            transform: translateY(5px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
    </>
  );
}
