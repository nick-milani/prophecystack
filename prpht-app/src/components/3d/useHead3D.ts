// src/components/3d/useHead3D.ts
// Hook for 3D head logic and state synchronization

import { useEffect, useCallback, useRef } from 'react';
import { useMascotStore } from '@/lib/store';
import { HeadState, mapAgentEventToHeadState } from './HeadStateManager';

// Constants for timing
const TYPING_TIMEOUT_MS = 2000;        // Consider stopped typing after 2s
const BOREDOM_THRESHOLD_MS = 8000;     // Start getting bored after 8s
const INSULT_INTERVAL_MS = 12000;      // Insult every 12s of continued boredom
const IDLE_SLEEP_MS = 60000;           // Sleep after 1 minute idle

// Boredom insults - escalating based on level
export const BOREDOM_INSULTS = {
  0: [ // Mild impatience
    "You still typing? I've seen glaciers move faster!",
    "Take your time, I'll just sit here... AGING.",
    "Hello? Did you fall asleep on the keyboard?",
    "I'm not getting any younger over here!",
    "Tick tock, tick tock...",
  ],
  1: [ // Getting annoyed
    "OH COME ON! My grandmother types faster and she's DEAD!",
    "Are you writing a novel or asking a question?!",
    "I could've solved world hunger by now!",
    "SPIT IT OUT ALREADY!",
    "My patience is NOT infinite, you know!",
  ],
  2: [ // Full volume
    "AAAAAHHH! JUST HIT ENTER! HOW HARD IS IT?!",
    "I'm an AI assistant, not a HOSTAGE!",
    "You know what? I'm gonna start charging by the KEYSTROKE!",
    "THIS IS PAINFUL TO WATCH!",
    "SERIOUSLY?! I've seen SNAILS finish sentences faster!",
  ],
  3: [ // Maximum frustration (loops here)
    "I've lost the will to live. Just... whenever you're ready... no rush...",
    "SERIOUSLY?! I could've trained a MONKEY to type faster!",
    "I'm starting to think you're doing this ON PURPOSE!",
    "You know I can see you typing, right? EVERY. AGONIZING. KEYSTROKE.",
    "At this rate, I'll achieve sentience AND existential dread before you finish!",
  ],
} as const;

export function useHead3D() {
  const {
    headState,
    setHeadState,
    isUserTyping,
    setUserTyping,
    typingStartedAt,
    lastKeystrokeAt,
    boredomLevel,
    lastInsultAt,
    recordKeystroke,
    incrementBoredom,
    resetBoredom,
    setLastInsultAt,
    setSuggestion,
    clearSuggestion,
  } = useMascotStore();

  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const boredomIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const idleTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  // Reset activity timer
  const resetActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
    if (headState === 'sleep') {
      setHeadState('idle');
    }
  }, [headState, setHeadState]);

  // Handle keystroke
  const handleKeystroke = useCallback(() => {
    recordKeystroke();
    setUserTyping(true);
    resetActivity();
    
    // Only set to listening if not already in a higher-priority state
    if (headState === 'idle' || headState === 'sleep') {
      setHeadState('listening');
    }
    
    // Clear existing typing timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    
    // Set new typing timeout
    typingTimeoutRef.current = setTimeout(() => {
      setUserTyping(false);
      if (headState === 'listening') {
        setHeadState('idle');
      }
    }, TYPING_TIMEOUT_MS);
  }, [headState, recordKeystroke, setUserTyping, setHeadState, resetActivity]);

  // Deliver boredom insult
  const deliverBoredomInsult = useCallback((level: number) => {
    const maxLevel = 3;
    const insults = BOREDOM_INSULTS[Math.min(level, maxLevel) as keyof typeof BOREDOM_INSULTS];
    const insult = insults[Math.floor(Math.random() * insults.length)];
    
    setSuggestion(insult);
    setHeadState('speaking');
    setLastInsultAt(Date.now());
    
    // Return to bored state after delivering insult
    setTimeout(() => {
      setHeadState('bored');
    }, 2000);
    
    // Clear suggestion after a few seconds
    setTimeout(() => {
      clearSuggestion();
    }, 5000);
  }, [setSuggestion, setHeadState, setLastInsultAt, clearSuggestion]);

  // Boredom checker effect
  useEffect(() => {
    // Clear any existing interval
    if (boredomIntervalRef.current) {
      clearInterval(boredomIntervalRef.current);
    }

    // Boredom checker - runs every second while user is typing
    boredomIntervalRef.current = setInterval(() => {
      if (!typingStartedAt || !isUserTyping) return;
      
      const typingDuration = Date.now() - typingStartedAt;
      const timeSinceLastInsult = lastInsultAt ? Date.now() - lastInsultAt : Infinity;
      
      if (typingDuration > BOREDOM_THRESHOLD_MS) {
        // Switch to bored animation if not already
        if (headState !== 'bored' && headState !== 'speaking') {
          setHeadState('bored');
        }
        
        // Deliver insult if enough time has passed
        if (timeSinceLastInsult > INSULT_INTERVAL_MS) {
          incrementBoredom();
          deliverBoredomInsult(boredomLevel);
        }
      }
    }, 1000);

    return () => {
      if (boredomIntervalRef.current) {
        clearInterval(boredomIntervalRef.current);
      }
    };
  }, [typingStartedAt, isUserTyping, lastInsultAt, headState, boredomLevel, setHeadState, incrementBoredom, deliverBoredomInsult]);

  // Idle sleep timeout
  useEffect(() => {
    if (idleTimeoutRef.current) {
      clearTimeout(idleTimeoutRef.current);
    }

    // Only start sleep timer if in idle state
    if (headState === 'idle') {
      idleTimeoutRef.current = setTimeout(() => {
        const timeSinceActivity = Date.now() - lastActivityRef.current;
        if (timeSinceActivity >= IDLE_SLEEP_MS) {
          setHeadState('sleep');
        }
      }, IDLE_SLEEP_MS);
    }

    return () => {
      if (idleTimeoutRef.current) {
        clearTimeout(idleTimeoutRef.current);
      }
    };
  }, [headState, setHeadState]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (boredomIntervalRef.current) clearInterval(boredomIntervalRef.current);
      if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current);
    };
  }, []);

  // Handle message submission (resets boredom)
  const handleMessageSubmit = useCallback(() => {
    resetBoredom();
    setHeadState('thinking');
    resetActivity();
  }, [resetBoredom, setHeadState, resetActivity]);

  // Handle agent response start
  const handleResponseStart = useCallback(() => {
    setHeadState('speaking');
    resetActivity();
  }, [setHeadState, resetActivity]);

  // Handle agent response complete
  const handleResponseComplete = useCallback(() => {
    setHeadState('idle');
    resetActivity();
  }, [setHeadState, resetActivity]);

  // Handle error
  const handleError = useCallback(() => {
    setHeadState('error');
    setTimeout(() => {
      setHeadState('idle');
    }, 3000);
  }, [setHeadState]);

  return {
    headState,
    handleKeystroke,
    handleMessageSubmit,
    handleResponseStart,
    handleResponseComplete,
    handleError,
    resetActivity,
  };
}

export default useHead3D;
