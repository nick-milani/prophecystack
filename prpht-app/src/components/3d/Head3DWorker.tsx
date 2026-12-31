'use client';

import { useRef, useEffect, useCallback, useState } from 'react';
import { useMascotStore } from '@/lib/store';

/**
 * Head3DWorker - 3D Head rendered in a Web Worker
 * 
 * Uses OffscreenCanvas to move ALL Three.js work off the main thread.
 * The main thread only handles message passing - no geometry or rendering.
 */

const PULL_COMPLAINTS = [
  "HEY! Hands off the merchandise!",
  "Do you MIND?!",
  "What are you, five years old?!",
  "Stop that! I'm not a stress ball!",
  "OW! That's attached, you know!",
];

interface Head3DWorkerProps {
  size?: 'small' | 'large';
  interactive?: boolean;
  className?: string;
}

type HeadState = 'idle' | 'listening' | 'thinking' | 'speaking';

// Track workers by canvas element - persists across StrictMode double-runs
const canvasWorkerMap = new WeakMap<HTMLCanvasElement, Worker>();
const canvasReadyMap = new WeakMap<HTMLCanvasElement, boolean>();

export function Head3DWorker({ size = 'large', interactive = true, className }: Head3DWorkerProps) {
  const headState = useMascotStore((state) => state.headState);
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Drag state
  const isDraggingRef = useRef(false);
  const lastMouseRef = useRef({ x: 0, y: 0 });
  
  const dimensions = size === 'small' 
    ? { width: 64, height: 64 }
    : { width: '100%', height: '100%' };

  // Initialize worker and OffscreenCanvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    // Check if we already have a worker for this canvas (StrictMode re-run)
    const existingWorker = canvasWorkerMap.get(canvas);
    if (existingWorker) {
      console.log('[Head3D] Reusing existing worker');
      // Check if it was already ready
      if (canvasReadyMap.get(canvas)) {
        setIsReady(true);
      }
      return; // Don't re-initialize, don't clean up on unmount
    }
    
    // Check for OffscreenCanvas support
    if (!('transferControlToOffscreen' in canvas)) {
      console.warn('[Head3D] OffscreenCanvas not supported');
      setError('OffscreenCanvas not supported');
      return;
    }
    
    let timeoutId: NodeJS.Timeout | null = null;
    
    try {
      console.log('[Head3D] Creating new worker');
      
      // Create worker
      const worker = new Worker(
        new URL('./head-worker.ts', import.meta.url),
        { type: 'module' }
      );
      
      // Store in WeakMap BEFORE transfer
      canvasWorkerMap.set(canvas, worker);
      
      // Transfer canvas to worker
      const offscreen = canvas.transferControlToOffscreen();
      const rect = canvas.getBoundingClientRect();
      
      worker.postMessage({
        type: 'init',
        canvas: offscreen,
        width: rect.width || 400,
        height: rect.height || 400,
        pixelRatio: Math.min(window.devicePixelRatio, 2),
        baseUrl: window.location.origin, // Pass origin for GLB loading
      }, [offscreen]);
      
      // Listen for ready message
      worker.onmessage = (e) => {
        if (e.data.type === 'ready') {
          console.log('[Head3D] Worker ready');
          canvasReadyMap.set(canvas, true);
          setIsReady(true);
          if (timeoutId) clearTimeout(timeoutId);
        }
      };
      
      worker.onerror = (e) => {
        console.error('[Head3D] Worker error:', e);
        setError('Worker failed');
      };
      
      // Timeout fallback
      timeoutId = setTimeout(() => {
        if (!canvasReadyMap.get(canvas)) {
          console.warn('[Head3D] Worker timeout');
          setError('Worker timeout');
        }
      }, 5000);
      
    } catch (err) {
      console.error('[Head3D] Failed to create worker:', err);
      setError('Failed to create worker');
    }
    
    // Handle resize
    const handleResize = () => {
      const worker = canvasWorkerMap.get(canvas);
      if (!worker) return;
      const rect = canvas.getBoundingClientRect();
      worker.postMessage({
        type: 'resize',
        width: rect.width,
        height: rect.height,
      });
    };
    
    window.addEventListener('resize', handleResize);
    
    // Cleanup - but DON'T kill the worker (it survives StrictMode)
    // The WeakMap will clean up when canvas is GC'd
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      window.removeEventListener('resize', handleResize);
      // Note: We intentionally don't terminate the worker here
      // It will be cleaned up when the canvas element is garbage collected
    };
  }, []);

  // Update state in worker
  useEffect(() => {
    const canvas = canvasRef.current;
    const worker = canvas ? canvasWorkerMap.get(canvas) : null;
    if (!worker || !isReady) return;
    
    const mapState = (state: string): HeadState => {
      switch (state) {
        case 'listening': return 'listening';
        case 'thinking': return 'thinking';
        case 'speaking': return 'speaking';
        case 'bored': return 'thinking';
        case 'error': return 'speaking';
        default: return 'idle';
      }
    };
    
    worker.postMessage({
      type: 'setState',
      state: mapState(headState),
    });
  }, [headState, isReady]);

  // Handle mouse down - start dragging
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!interactive || !isReady) return;
    isDraggingRef.current = true;
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
  }, [interactive, isReady]);

  // Handle mouse move - rotate head
  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDraggingRef.current || !interactive || !isReady) return;
    
    const canvas = canvasRef.current;
    const worker = canvas ? canvasWorkerMap.get(canvas) : null;
    if (!worker) return;
    
    const deltaX = e.clientX - lastMouseRef.current.x;
    const deltaY = e.clientY - lastMouseRef.current.y;
    
    // Send rotation delta to worker
    // Drag left = rotate head left (positive Y rotation)
    // Drag up = tilt head up (negative X rotation)
    worker.postMessage({
      type: 'rotate',
      deltaX: deltaX * 0.01, // Scale down for smooth rotation
      deltaY: deltaY * 0.01,
    });
    
    lastMouseRef.current = { x: e.clientX, y: e.clientY };
  }, [interactive, isReady]);

  // Handle mouse up - stop dragging, do scale pop
  const handleMouseUp = useCallback(() => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    
    const canvas = canvasRef.current;
    const worker = canvas ? canvasWorkerMap.get(canvas) : null;
    if (!worker || !isReady) return;
    
    // Trigger scale pop effect
    worker.postMessage({ type: 'scalePop' });
  }, [isReady]);

  // Handle mouse leave - stop dragging
  const handleMouseLeave = useCallback(() => {
    isDraggingRef.current = false;
  }, []);

  // Handle right-click
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    if (!interactive) return;
    
    const { incrementRightClickDrag, rightClickDragCount, setSuggestion, clearSuggestion, setHeadState } = useMascotStore.getState();
    
    incrementRightClickDrag();
    const newCount = rightClickDragCount + 1;
    
    if (newCount % 2 === 0) {
      const complaint = PULL_COMPLAINTS[Math.floor(Math.random() * PULL_COMPLAINTS.length)];
      setSuggestion(complaint);
      setHeadState('speaking');
      
      setTimeout(() => {
        clearSuggestion();
        useMascotStore.getState().setHeadState('idle');
      }, 3000);
    }
  }, [interactive]);

  // Error fallback - use ASCII head
  if (error) {
    const { Head3D: AsciiHead } = require('./Head3DAscii');
    return <AsciiHead size={size} interactive={interactive} className={className} />;
  }

  return (
    <div 
      className={className}
      style={{
        width: dimensions.width,
        height: dimensions.height,
        background: 'transparent',
        borderRadius: size === 'small' ? '50%' : '0',
        overflow: 'visible',
        cursor: 'pointer',
        position: 'relative',
      }}
    >
      {!isReady && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#00FF41',
            fontSize: size === 'small' ? '1.5rem' : '3rem',
          }}
        >
          <span style={{ animation: 'pulse 1s ease-in-out infinite' }}>◉</span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
        onContextMenu={handleContextMenu}
        style={{
          width: '100%',
          height: '100%',
          display: 'block',
          opacity: isReady ? 1 : 0,
          transition: 'opacity 0.3s ease-in',
          cursor: isDraggingRef.current ? 'grabbing' : 'grab',
        }}
      />
    </div>
  );
}

export default Head3DWorker;
