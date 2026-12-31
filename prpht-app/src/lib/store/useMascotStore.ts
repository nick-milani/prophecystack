import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Import HeadState type (inline to avoid circular dependency)
export type HeadState = 
  | 'idle'
  | 'listening'
  | 'bored'
  | 'thinking'
  | 'speaking'
  | 'error'
  | 'sleep';

export interface MascotPosition {
  left?: number;
  top?: number;
}

interface MascotState {
  // Settings
  isVisible: boolean; // Global visibility setting (persistent)
  position: MascotPosition;
  reduceMotion: boolean; // Accessibility: reduce/disable animations
  
  // Session state
  isClosedThisSession: boolean; // Temporary close (not persisted)
  suggestion: string | null; // AI suggestion message
  
  // 3D Head state
  headState: HeadState;
  rightClickDragCount: number;
  lastComplaintTime: number | null;
  
  // Typing detection & boredom
  isUserTyping: boolean;
  typingStartedAt: number | null;
  lastKeystrokeAt: number | null;
  boredomLevel: number; // 0-3, increases over time (escalating insults)
  lastInsultAt: number | null;
  
  // Actions
  setVisible: (visible: boolean) => void;
  setPosition: (position: MascotPosition) => void;
  setReduceMotion: (reduce: boolean) => void;
  closeForSession: () => void;
  resetSession: () => void;
  setSuggestion: (message: string | null) => void;
  clearSuggestion: () => void;
  
  // 3D Head actions
  setHeadState: (state: HeadState) => void;
  incrementRightClickDrag: () => void;
  resetRightClickDragCount: () => void;
  setLastComplaintTime: (time: number | null) => void;
  
  // Typing detection actions
  setUserTyping: (isTyping: boolean) => void;
  recordKeystroke: () => void;
  incrementBoredom: () => void;
  resetBoredom: () => void;
  setLastInsultAt: (time: number) => void;
}

export const useMascotStore = create<MascotState>()(
  persist(
    (set) => ({
      // Initial state
      isVisible: true,
      position: {
        left: 32,
        top: undefined, // Will use bottom: 32 by default
      },
      reduceMotion: false,
      isClosedThisSession: false,
      suggestion: null,
      
      // 3D Head state
      headState: 'idle',
      rightClickDragCount: 0,
      lastComplaintTime: null,
      
      // Typing detection state
      isUserTyping: false,
      typingStartedAt: null,
      lastKeystrokeAt: null,
      boredomLevel: 0,
      lastInsultAt: null,
      
      // Actions
      setVisible: (isVisible) =>
        set({ isVisible, isClosedThisSession: !isVisible }),
      
      setPosition: (position) => set({ position }),
      
      setReduceMotion: (reduceMotion) => set({ reduceMotion }),
      
      closeForSession: () => set({ isClosedThisSession: true }),
      
      resetSession: () => set({ isClosedThisSession: false }),
      
      setSuggestion: (suggestion) => set({ suggestion }),
      
      clearSuggestion: () => set({ suggestion: null }),
      
      // 3D Head actions
      setHeadState: (headState) => set({ headState }),
      
      incrementRightClickDrag: () => set((state) => ({ 
        rightClickDragCount: state.rightClickDragCount + 1 
      })),
      
      resetRightClickDragCount: () => set({ rightClickDragCount: 0 }),
      
      setLastComplaintTime: (lastComplaintTime) => set({ lastComplaintTime }),
      
      // Typing detection actions
      setUserTyping: (isUserTyping) => set({ isUserTyping }),
      
      recordKeystroke: () => set((state) => ({
        lastKeystrokeAt: Date.now(),
        typingStartedAt: state.typingStartedAt ?? Date.now(),
      })),
      
      incrementBoredom: () => set((state) => ({
        boredomLevel: Math.min(3, state.boredomLevel + 1),
      })),
      
      resetBoredom: () => set({
        boredomLevel: 0,
        typingStartedAt: null,
        lastInsultAt: null,
        isUserTyping: false,
      }),
      
      setLastInsultAt: (lastInsultAt) => set({ lastInsultAt }),
    }),
    {
      name: 'mascot-storage',
      partialize: (state) => ({
        // Only persist settings, not session state or head state
        isVisible: state.isVisible,
        position: state.position,
        reduceMotion: state.reduceMotion,
      }),
    }
  )
);

