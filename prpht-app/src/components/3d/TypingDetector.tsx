'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useMascotStore } from '@/lib/store';
import { BOREDOM_INSULTS } from './useHead3D';

// Timing constants
const TYPING_TIMEOUT_MS = 2000;        // Consider stopped typing after 2s
const BOREDOM_THRESHOLD_MS = 8000;     // Start getting bored after 8s
const INSULT_INTERVAL_MS = 12000;      // Insult every 12s of continued boredom
const MAX_BOREDOM_LEVEL = 3;

interface TypingDetectorProps {
  /** Selector for the chat input element */
  inputSelector?: string;
  /** Selector for the chat form element */
  formSelector?: string;
  /** Enable/disable the detector */
  enabled?: boolean;
}

/**
 * TypingDetector component that monitors user typing and triggers boredom states
 * Renders nothing - purely for side effects
 */
export function TypingDetector({
  inputSelector = '[data-chat-input]',
  formSelector = '[data-chat-form]',
  enabled = true,
}: TypingDetectorProps) {
  const {
    setUserTyping,
    recordKeystroke,
    incrementBoredom,
    resetBoredom,
    setHeadState,
    setSuggestion,
    clearSuggestion,
    setLastInsultAt,
    typingStartedAt,
    lastInsultAt,
    boredomLevel,
    headState,
    isUserTyping,
  } = useMascotStore();

  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const boredomIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Deliver boredom insult
  const deliverBoredomInsult = useCallback((level: number) => {
    const insults = BOREDOM_INSULTS[Math.min(level, MAX_BOREDOM_LEVEL) as keyof typeof BOREDOM_INSULTS];
    const insult = insults[Math.floor(Math.random() * insults.length)];
    
    setSuggestion(insult);
    setHeadState('speaking');
    setLastInsultAt(Date.now());
    
    // Return to bored state after delivering insult
    setTimeout(() => {
      const currentState = useMascotStore.getState().headState;
      if (currentState === 'speaking') {
        setHeadState('bored');
      }
    }, 2000);
    
    // Clear suggestion after a few seconds
    setTimeout(() => {
      clearSuggestion();
    }, 5000);
  }, [setSuggestion, setHeadState, setLastInsultAt, clearSuggestion]);

  // Handle keydown event
  const handleKeyDown = useCallback(() => {
    if (!enabled) return;

    recordKeystroke();
    setUserTyping(true);
    
    // Switch to listening immediately when user types
    // This works from idle, sleep, speaking, or bored states
    const currentState = useMascotStore.getState().headState;
    if (currentState !== 'listening' && currentState !== 'thinking') {
      setHeadState('listening');
    }
    
    // Reset typing timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    
    typingTimeoutRef.current = setTimeout(() => {
      setUserTyping(false);
      const state = useMascotStore.getState().headState;
      if (state === 'listening') {
        setHeadState('idle');
      }
    }, TYPING_TIMEOUT_MS);
  }, [enabled, recordKeystroke, setUserTyping, setHeadState]);

  // Handle form submit
  const handleSubmit = useCallback(() => {
    if (!enabled) return;
    
    resetBoredom();
    setHeadState('thinking');
  }, [enabled, resetBoredom, setHeadState]);

  // Set up keyboard listener for chat input
  useEffect(() => {
    if (!enabled) return;

    // Find the chat input element
    const chatInput = document.querySelector(inputSelector);
    if (chatInput) {
      chatInput.addEventListener('keydown', handleKeyDown as EventListener);
    }

    // Find the form element
    const form = document.querySelector(formSelector);
    if (form) {
      form.addEventListener('submit', handleSubmit as EventListener);
    }

    return () => {
      if (chatInput) {
        chatInput.removeEventListener('keydown', handleKeyDown as EventListener);
      }
      if (form) {
        form.removeEventListener('submit', handleSubmit as EventListener);
      }
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, [enabled, inputSelector, formSelector, handleKeyDown, handleSubmit]);

  // Boredom checker interval
  useEffect(() => {
    if (!enabled) return;

    // Clear any existing interval
    if (boredomIntervalRef.current) {
      clearInterval(boredomIntervalRef.current);
    }

    // Start boredom checker
    boredomIntervalRef.current = setInterval(() => {
      const state = useMascotStore.getState();
      const { typingStartedAt, isUserTyping, lastInsultAt, boredomLevel, headState } = state;

      if (!typingStartedAt || !isUserTyping) return;
      
      const typingDuration = Date.now() - typingStartedAt;
      const timeSinceLastInsult = lastInsultAt ? Date.now() - lastInsultAt : Infinity;
      
      if (typingDuration > BOREDOM_THRESHOLD_MS) {
        // Switch to bored animation if not already in speaking or bored state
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
  }, [enabled, incrementBoredom, deliverBoredomInsult, setHeadState]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      if (boredomIntervalRef.current) {
        clearInterval(boredomIntervalRef.current);
      }
    };
  }, []);

  // This component renders nothing - it's purely for side effects
  return null;
}

export default TypingDetector;
