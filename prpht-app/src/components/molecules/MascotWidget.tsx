'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import Image from 'next/image';
// import dynamic from 'next/dynamic';
import { useMascotStore, useAgentStore } from '@/lib/store';

// =============================================================================
// 3D HEAD - COMMENTED OUT FOR NOW (keeping for potential future use)
// =============================================================================
// Dynamically import Head3D and HeadExplosion to avoid SSR issues with Three.js
// const Head3D = dynamic(() => import('@/components/3d/Head3D').then(mod => ({ default: mod.Head3D })), {
//   ssr: false,
//   loading: () => (
//     <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
//       {/* Fallback loading state */}
//       <div style={{
//         width: '80%',
//         height: '80%',
//         borderRadius: '50%',
//         border: '2px solid rgba(0,255,65,0.5)',
//         animation: 'pulse 1.5s ease-in-out infinite',
//       }} />
//     </div>
//   ),
// });

// const HeadExplosion = dynamic(
//   () => import('@/components/3d/HeadExplosion').then(mod => ({ default: mod.HeadExplosion })),
//   { ssr: false }
// );
// =============================================================================

const DRAG_THRESHOLD = 5; // Pixels before we consider it a drag

export const MascotWidget = () => {
  const {
    isVisible,
    isClosedThisSession,
    position,
    suggestion,
    setPosition,
    closeForSession,
    clearSuggestion,
  } = useMascotStore();
  
  const setMode = useAgentStore((state) => state.setMode);

  const widgetRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef({
    isDragging: false,
    startX: 0,
    startY: 0,
    startLeft: 0,
    startTop: 0,
    hasMoved: false,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [isExploding, setIsExploding] = useState(false);
  const [currentPos, setCurrentPos] = useState({ left: position.left ?? 32, top: position.top });

  // Sync position from store
  useEffect(() => {
    setCurrentPos({ left: position.left ?? 32, top: position.top });
  }, [position.left, position.top]);

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!dragStateRef.current.isDragging) return;

    const deltaX = e.clientX - dragStateRef.current.startX;
    const deltaY = e.clientY - dragStateRef.current.startY;

    // Check if we've moved past the threshold
    if (!dragStateRef.current.hasMoved && (Math.abs(deltaX) > DRAG_THRESHOLD || Math.abs(deltaY) > DRAG_THRESHOLD)) {
      dragStateRef.current.hasMoved = true;
      setIsDragging(true);
    }

    if (dragStateRef.current.hasMoved) {
      const newLeft = Math.max(0, Math.min(window.innerWidth - 80, dragStateRef.current.startLeft + deltaX));
      const newTop = Math.max(0, Math.min(window.innerHeight - 80, dragStateRef.current.startTop + deltaY));
      setCurrentPos({ left: newLeft, top: newTop });
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    if (dragStateRef.current.isDragging) {
      // If we moved, persist the position to store
      if (dragStateRef.current.hasMoved) {
        setPosition(currentPos);
      } else {
        // Pure click - navigate to agent mode
        clearSuggestion();
        setMode('agent');
      }
    }
    
    dragStateRef.current.isDragging = false;
    dragStateRef.current.hasMoved = false;
    setIsDragging(false);
  }, [currentPos, setPosition, clearSuggestion, setMode]);

  // Add/remove global listeners
  useEffect(() => {
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  const handleMouseDown = (e: React.MouseEvent) => {
    // Don't start drag on close button
    if ((e.target as HTMLElement).closest('.mascot-close')) return;
    
    e.preventDefault(); // Prevent text selection while dragging

    const rect = widgetRef.current?.getBoundingClientRect();
    if (rect) {
      dragStateRef.current = {
        isDragging: true,
        startX: e.clientX,
        startY: e.clientY,
        startLeft: rect.left,
        startTop: rect.top,
        hasMoved: false,
      };
    }
  };

  const handleClose = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    // Trigger explosion animation
    setIsExploding(true);
  };

  const handleExplosionComplete = useCallback(() => {
    setIsExploding(false);
    closeForSession();
  }, [closeForSession]);

  // Don't render if not visible or closed this session
  if (!isVisible || isClosedThisSession) return null;

  return (
    <div
      ref={widgetRef}
      onMouseDown={handleMouseDown}
      style={{
        position: 'fixed',
        left: currentPos.left ?? 32,
        top: currentPos.top,
        bottom: currentPos.top === undefined ? 32 : undefined,
        width: '80px',
        height: '80px',
        zIndex: 9999,
        cursor: isDragging ? 'grabbing' : 'pointer',
        transition: isDragging ? 'none' : 'transform 0.2s ease, box-shadow 0.2s ease',
        transform: isDragging ? 'scale(1.05)' : 'scale(1)',
        userSelect: 'none',
      }}
    >
      {/* Close button */}
      <button
        className="mascot-close"
        onClick={handleClose}
        style={{
          position: 'absolute',
          top: '-6px',
          right: '-6px',
          width: '20px',
          height: '20px',
          borderRadius: '50%',
          background: 'rgba(0,0,0,0.8)',
          border: '1px solid rgba(255,255,255,0.2)',
          color: '#9a9ab5',
          fontSize: '12px',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: 0,
          transition: 'opacity 0.2s ease',
          zIndex: 10,
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.opacity = '1';
          e.currentTarget.style.color = '#fff';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.opacity = '0';
        }}
      >
        ×
      </button>

      {/* Avatar container */}
      <div
        style={{
          width: '80px',
          height: '80px',
          borderRadius: '50%',
          background: isExploding ? 'transparent' : 'radial-gradient(circle at 30% 30%, rgba(0,255,65,0.2), rgba(10,10,16,0.9))',
          border: isExploding ? 'none' : '2px solid rgba(0,255,65,0.5)',
          boxShadow: isExploding
            ? 'none'
            : suggestion
              ? '0 0 20px rgba(0,255,65,0.6), 0 0 40px rgba(0,255,65,0.3)'
              : '0 4px 20px rgba(0,0,0,0.4), 0 0 15px rgba(0,255,65,0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: isExploding ? 'visible' : 'hidden',
          animation: isExploding ? 'none' : 'mascotFloat 4s ease-in-out infinite',
          position: 'relative',
        }}
        onMouseEnter={(e) => {
          if (isExploding) return;
          e.currentTarget.style.borderColor = '#00ff41';
          e.currentTarget.style.boxShadow = '0 0 24px rgba(0,255,65,0.5)';
          const closeBtn = e.currentTarget.parentElement?.querySelector('.mascot-close') as HTMLElement;
          if (closeBtn) closeBtn.style.opacity = '1';
        }}
        onMouseLeave={(e) => {
          if (isExploding) return;
          e.currentTarget.style.borderColor = 'rgba(0,255,65,0.5)';
          e.currentTarget.style.boxShadow = suggestion
            ? '0 0 20px rgba(0,255,65,0.6), 0 0 40px rgba(0,255,65,0.3)'
            : '0 4px 20px rgba(0,0,0,0.4)';
          const closeBtn = e.currentTarget.parentElement?.querySelector('.mascot-close') as HTMLElement;
          if (closeBtn) closeBtn.style.opacity = '0';
        }}
      >
        {/* Original Prophet Avatar */}
        {isExploding ? (
          // Simple fade-out explosion effect for image avatar
          <div
            style={{
              width: '100%',
              height: '100%',
              animation: 'explode 0.5s ease-out forwards',
            }}
            onAnimationEnd={handleExplosionComplete}
          >
            <Image
              src="/head-wireframe.png"
              alt="Prophet AI"
              width={72}
              height={72}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                filter: 'brightness(1.2) drop-shadow(0 0 8px rgba(0,255,65,0.8))',
              }}
            />
          </div>
        ) : (
          <Image
            src="/head-wireframe.png"
            alt="Prophet AI"
            width={72}
            height={72}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              filter: 'brightness(1.2) drop-shadow(0 0 6px rgba(0,255,65,0.6))',
              animation: 'headPulse 3s ease-in-out infinite',
            }}
          />
        )}
        
        {/* =================================================================
            3D HEAD - COMMENTED OUT FOR NOW (keeping for potential future use)
            =================================================================
        {isExploding ? (
          <HeadExplosion onComplete={handleExplosionComplete} duration={1200} />
        ) : (
          <Head3D size="small" interactive={false} />
        )}
            ================================================================= */}
      </div>

      {/* Notification pulse */}
      {suggestion && (
        <div
          style={{
            position: 'absolute',
            top: '-4px',
            right: '-4px',
            width: '16px',
            height: '16px',
            borderRadius: '50%',
            background: '#00ff41',
            animation: 'pulse 1.5s ease-in-out infinite',
          }}
        />
      )}

      {/* Tooltip */}
      <div
        style={{
          position: 'absolute',
          left: 'calc(100% + 12px)',
          top: '50%',
          transform: 'translateY(-50%)',
          background: 'rgba(10,10,16,0.95)',
          border: '1px solid rgba(0,255,65,0.3)',
          borderRadius: '8px',
          padding: '0.5rem 0.75rem',
          fontSize: '0.8rem',
          color: suggestion ? '#00ff41' : '#f2f2ff',
          whiteSpace: 'nowrap',
          opacity: 0,
          pointerEvents: 'none',
          transition: 'opacity 0.2s ease',
          boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
        }}
        className="mascot-tooltip"
      >
        {suggestion || 'Click to chat with AI'}
        {/* Arrow */}
        <div
          style={{
            position: 'absolute',
            left: '-6px',
            top: '50%',
            transform: 'translateY(-50%)',
            width: 0,
            height: 0,
            borderTop: '6px solid transparent',
            borderBottom: '6px solid transparent',
            borderRight: '6px solid rgba(0,255,65,0.3)',
          }}
        />
      </div>

      <style>{`
        @keyframes mascotFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
        @keyframes pulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.2); opacity: 0.7; }
        }
        @keyframes headPulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.05); }
        }
        @keyframes explode {
          0% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.5); opacity: 0.5; }
          100% { transform: scale(2); opacity: 0; }
        }
        .mascot-widget:hover .mascot-tooltip,
        div:has(.mascot-close):hover .mascot-tooltip {
          opacity: 1 !important;
        }
      `}</style>
    </div>
  );
};
