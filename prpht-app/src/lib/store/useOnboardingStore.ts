/**
 * Onboarding Store
 * 
 * Manages the first-login onboarding experience state.
 * Tracks progress, current step, and UI state for tutorials.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type OnboardingStep =
  | 'welcome'
  | 'explain_platform'
  | 'show_dashboard'
  | 'show_integrations'
  | 'create_prophecy'
  | 'add_step'
  | 'test_step'
  | 'celebration'
  | 'complete';

export interface OnboardingState {
  // Core state
  isOnboarding: boolean;
  currentStep: OnboardingStep;
  completedSteps: OnboardingStep[];
  hasCompletedOnboarding: boolean;
  wasSkipped: boolean;
  
  // UI state
  highlightElement: string | null;
  speechBubble: {
    text: string;
    visible: boolean;
    position?: 'top' | 'bottom' | 'left' | 'right';
  } | null;
  showSpotlight: boolean;
  spotlightTarget: string | null;
  
  // Demo prophecy
  demoProphecyId: string | null;
  
  // Actions
  startOnboarding: () => void;
  nextStep: () => void;
  goToStep: (step: OnboardingStep) => void;
  completeStep: (step: OnboardingStep) => void;
  skipOnboarding: () => void;
  finishOnboarding: () => void;
  resetOnboarding: () => void;
  
  // UI actions
  setHighlight: (elementId: string | null) => void;
  showSpeechBubble: (text: string, position?: 'top' | 'bottom' | 'left' | 'right') => void;
  hideSpeechBubble: () => void;
  setSpotlight: (targetId: string | null) => void;
  setDemoProphecyId: (id: string | null) => void;
}

const STEP_ORDER: OnboardingStep[] = [
  'welcome',
  'explain_platform',
  'show_dashboard',
  'show_integrations',
  'create_prophecy',
  'add_step',
  'test_step',
  'celebration',
  'complete',
];

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set, get) => ({
      // Initial state
      isOnboarding: false,
      currentStep: 'welcome',
      completedSteps: [],
      hasCompletedOnboarding: false,
      wasSkipped: false,
      highlightElement: null,
      speechBubble: null,
      showSpotlight: false,
      spotlightTarget: null,
      demoProphecyId: null,
      
      // Core actions
      startOnboarding: () => set({
        isOnboarding: true,
        currentStep: 'welcome',
        completedSteps: [],
        wasSkipped: false,
      }),
      
      nextStep: () => {
        const { currentStep, completedSteps } = get();
        const currentIndex = STEP_ORDER.indexOf(currentStep);
        const nextIndex = currentIndex + 1;
        
        if (nextIndex < STEP_ORDER.length) {
          const nextStep = STEP_ORDER[nextIndex];
          set({
            currentStep: nextStep,
            completedSteps: [...completedSteps, currentStep],
            highlightElement: null,
            speechBubble: null,
            showSpotlight: false,
            spotlightTarget: null,
          });
        } else {
          // Finished all steps
          get().finishOnboarding();
        }
      },
      
      goToStep: (step) => set({
        currentStep: step,
        highlightElement: null,
        speechBubble: null,
        showSpotlight: false,
        spotlightTarget: null,
      }),
      
      completeStep: (step) => {
        const { completedSteps } = get();
        if (!completedSteps.includes(step)) {
          set({ completedSteps: [...completedSteps, step] });
        }
      },
      
      skipOnboarding: () => set({
        isOnboarding: false,
        wasSkipped: true,
        hasCompletedOnboarding: true,
        highlightElement: null,
        speechBubble: null,
        showSpotlight: false,
        spotlightTarget: null,
      }),
      
      finishOnboarding: () => set({
        isOnboarding: false,
        hasCompletedOnboarding: true,
        currentStep: 'complete',
        highlightElement: null,
        speechBubble: null,
        showSpotlight: false,
        spotlightTarget: null,
      }),
      
      resetOnboarding: () => set({
        isOnboarding: false,
        currentStep: 'welcome',
        completedSteps: [],
        hasCompletedOnboarding: false,
        wasSkipped: false,
        highlightElement: null,
        speechBubble: null,
        showSpotlight: false,
        spotlightTarget: null,
        demoProphecyId: null,
      }),
      
      // UI actions
      setHighlight: (elementId) => set({ highlightElement: elementId }),
      
      showSpeechBubble: (text, position = 'right') => set({
        speechBubble: { text, visible: true, position },
      }),
      
      hideSpeechBubble: () => set({
        speechBubble: null,
      }),
      
      setSpotlight: (targetId) => set({
        showSpotlight: !!targetId,
        spotlightTarget: targetId,
      }),
      
      setDemoProphecyId: (id) => set({ demoProphecyId: id }),
    }),
    {
      name: 'onboarding-storage',
      partialize: (state) => ({
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        wasSkipped: state.wasSkipped,
        completedSteps: state.completedSteps,
      }),
    }
  )
);

// Helper hook for onboarding scripts
export function useOnboardingProgress() {
  const { currentStep, completedSteps, isOnboarding } = useOnboardingStore();
  
  const progress = STEP_ORDER.indexOf(currentStep);
  const total = STEP_ORDER.length - 1; // Exclude 'complete'
  const percentage = Math.round((progress / total) * 100);
  
  return {
    currentStep,
    completedSteps,
    isOnboarding,
    progress,
    total,
    percentage,
    isComplete: currentStep === 'complete',
  };
}
