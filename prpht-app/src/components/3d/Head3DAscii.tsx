'use client';

import { useRef, useEffect, useCallback, useState } from 'react';
import { useMascotStore } from '@/lib/store';

// Complaint messages when pulling the head too much
const PULL_COMPLAINTS = [
  "HEY! Hands off the merchandise!",
  "Do you MIND?!",
  "What are you, five years old?!",
  "Stop that! I'm not a stress ball!",
  "OW! That's attached, you know!",
  "Keep pulling and see what happens!",
  "I will REMEMBER this!",
  "Is this fun for you?! IS IT?!",
];

interface Head3DProps {
  size?: 'small' | 'large';
  interactive?: boolean;
  className?: string;
}

/**
 * Simple ASCII/CSS-based head placeholder
 * The complex 3D WireframeHead was causing Chrome to hang.
 * This is a lightweight alternative until we can optimize the 3D version.
 */
export function Head3D({ size = 'large', interactive = true, className }: Head3DProps) {
  const headState = useMascotStore((state) => state.headState);
  
  const [rotation, setRotation] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  
  const dimensions = size === 'small' 
    ? { width: 64, height: 64 }
    : { width: '100%', height: '100%' };

  // Slow rotation animation
  useEffect(() => {
    const interval = setInterval(() => {
      setRotation(r => (r + 0.5) % 360);
    }, 50);
    
    return () => clearInterval(interval);
  }, []);

  // Handle right-click drag
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    if (!interactive) return;
    
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    setIsDragging(true);
  }, [interactive]);

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseUp = () => {
      const { incrementRightClickDrag, rightClickDragCount, setSuggestion, clearSuggestion, setHeadState } = useMascotStore.getState();
      
      incrementRightClickDrag();
      const newCount = rightClickDragCount + 1;
      
      if (newCount % 2 === 0 || newCount % 3 === 0) {
        const complaint = PULL_COMPLAINTS[Math.floor(Math.random() * PULL_COMPLAINTS.length)];
        setSuggestion(complaint);
        setHeadState('speaking');
        
        setTimeout(() => {
          clearSuggestion();
          useMascotStore.getState().setHeadState('idle');
        }, 3000);
      }
      
      setIsDragging(false);
    };

    window.addEventListener('mouseup', handleMouseUp);
    return () => window.removeEventListener('mouseup', handleMouseUp);
  }, [isDragging]);

  // Get expression based on state
  const getExpression = () => {
    switch (headState) {
      case 'listening': return { eyes: '◉ ◉', mouth: '○', brows: '╱ ╲' };
      case 'thinking': return { eyes: '◎ ◎', mouth: '～', brows: '─ ─' };
      case 'speaking': return { eyes: '◉ ◉', mouth: '◯', brows: '╲ ╱' };
      case 'bored': return { eyes: '─ ─', mouth: '︵', brows: '╱ ╲' };
      case 'error': return { eyes: '✕ ✕', mouth: '△', brows: '╲ ╱' };
      default: return { eyes: '◉ ◉', mouth: '‿', brows: '─ ─' };
    }
  };

  const expr = getExpression();
  const isSmall = size === 'small';
  const pulseAnimation = headState === 'thinking' ? 'pulse 1s ease-in-out infinite' : 'none';

  return (
    <div 
      className={className}
      onContextMenu={handleContextMenu}
      style={{
        width: dimensions.width,
        height: dimensions.height,
        background: '#000',
        borderRadius: isSmall ? '50%' : '0',
        overflow: 'hidden',
        cursor: isDragging ? 'grabbing' : 'pointer',
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Wireframe grid background */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `
            linear-gradient(rgba(0,255,65,0.1) 1px, transparent 1px),
            linear-gradient(90deg, rgba(0,255,65,0.1) 1px, transparent 1px)
          `,
          backgroundSize: isSmall ? '8px 8px' : '20px 20px',
          transform: `rotate(${rotation * 0.1}deg)`,
          opacity: 0.5,
        }}
      />
      
      {/* ASCII Face */}
      <div
        style={{
          position: 'relative',
          color: '#00FF41',
          fontFamily: 'monospace',
          fontSize: isSmall ? '0.6rem' : '1.5rem',
          lineHeight: 1.2,
          textAlign: 'center',
          textShadow: '0 0 10px #00FF41',
          animation: pulseAnimation,
          transform: `perspective(500px) rotateY(${Math.sin(rotation * 0.02) * 10}deg)`,
        }}
      >
        {/* Beret */}
        <div style={{ fontSize: isSmall ? '0.8rem' : '2rem', marginBottom: isSmall ? '-2px' : '-8px' }}>
          ▓▓▓
        </div>
        
        {/* Eyebrows */}
        <div style={{ letterSpacing: isSmall ? '0.2rem' : '0.8rem' }}>
          {expr.brows}
        </div>
        
        {/* Eyes */}
        <div style={{ 
          letterSpacing: isSmall ? '0.15rem' : '0.5rem',
          fontSize: isSmall ? '0.7rem' : '1.8rem',
        }}>
          {expr.eyes}
        </div>
        
        {/* Nose */}
        <div style={{ fontSize: isSmall ? '0.4rem' : '0.8rem' }}>
          ▼
        </div>
        
        {/* Mouth */}
        <div style={{ 
          fontSize: isSmall ? '0.8rem' : '2rem',
          marginTop: isSmall ? '-2px' : '-4px',
        }}>
          {expr.mouth}
        </div>
        
        {/* Hair tufts */}
        {!isSmall && (
          <>
            <div style={{ 
              position: 'absolute', 
              left: '-20px', 
              top: '20%',
              transform: 'rotate(-30deg)',
              fontSize: '1rem',
            }}>
              ≋
            </div>
            <div style={{ 
              position: 'absolute', 
              right: '-20px', 
              top: '20%',
              transform: 'rotate(30deg)',
              fontSize: '1rem',
            }}>
              ≋
            </div>
          </>
        )}
      </div>
      
      {/* Glow effect */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'radial-gradient(circle at center, rgba(0,255,65,0.1) 0%, transparent 70%)',
          pointerEvents: 'none',
        }}
      />
    </div>
  );
}

export default Head3D;
