'use client';

import { useEffect, useCallback } from 'react';
import { useOnboardingStore, useAgentStore } from '@/lib/store';
import { Spotlight } from './Spotlight';
import { SpeechBubble } from './SpeechBubble';
import { SkipButton } from './SkipButton';

interface OnboardingProviderProps {
  children: React.ReactNode;
}

// Onboarding step scripts
const STEP_SCRIPTS: Record<string, {
  message: string;
  spotlight?: string;
  action?: 'navigate' | 'wait' | 'agent';
  target?: string;
}> = {
  welcome: {
    message: "WELCOME TO PROPHECYSTACK! 🎉 I'm The Prophet, and I'm here to help you build PROPHECIES—automated operations that connect your apps and make magic happen!",
  },
  explain_platform: {
    message: "Think of me as your overly enthusiastic integration fabric guide! I can help you connect APIs, build prophecies, and troubleshoot issues. Let me show you around!",
  },
  show_dashboard: {
    message: "This is your Dashboard—command central! You'll see your prophecies, recent activity, and quick stats here.",
    spotlight: 'dashboard-stats',
  },
  show_integrations: {
    message: "Head to Integrations to connect your apps—Stripe, Notion, Slack, and more! But first, let's create something cool together.",
    spotlight: 'nav-integrations',
  },
  create_prophecy: {
    message: "Time to create your first prophecy! Don't worry, I've got a demo ready that works without any real credentials. Click 'Create Prophecy' or just ask me!",
    spotlight: 'create-prophecy-btn',
  },
  add_step: {
    message: "Awesome! Now we're in the builder. Each prophecy has steps that run in sequence. I've set up a simple demo for you. Check it out!",
    spotlight: 'builder-timeline',
  },
  test_step: {
    message: "See that play button? Click it to test your step! This runs the code and shows you the output. Go ahead, give it a try!",
    spotlight: 'test-step-btn',
  },
  celebration: {
    message: "🎉 BOOM! You just ran your first Prophecy! You're officially a prophecystack wizard now! Well... apprentice wizard. But we'll get you there!",
  },
};

/**
 * OnboardingProvider wraps the app and manages the onboarding experience.
 * It displays the spotlight, speech bubbles, and controls the flow.
 */
export function OnboardingProvider({ children }: OnboardingProviderProps) {
  const {
    isOnboarding,
    currentStep,
    showSpeechBubble,
    setSpotlight,
    nextStep,
    skipOnboarding,
  } = useOnboardingStore();
  
  const { setMode } = useAgentStore();

  // Execute step script when step changes
  useEffect(() => {
    if (!isOnboarding) return;

    const script = STEP_SCRIPTS[currentStep];
    if (!script) return;

    // Small delay for smooth transitions
    const timer = setTimeout(() => {
      // Show the message
      showSpeechBubble(script.message);
      
      // Set spotlight if defined
      if (script.spotlight) {
        setSpotlight(script.spotlight);
      } else {
        setSpotlight(null);
      }
      
      // Execute action if defined
      if (script.action === 'agent') {
        setMode('agent');
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [isOnboarding, currentStep, showSpeechBubble, setSpotlight, setMode]);

  // Handle keyboard shortcuts
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (!isOnboarding) return;

    if (e.key === 'Escape') {
      if (confirm('Skip the rest of the tutorial? You can replay it from Settings.')) {
        skipOnboarding();
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      nextStep();
    }
  }, [isOnboarding, skipOnboarding, nextStep]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  return (
    <>
      <Spotlight>
        {children}
      </Spotlight>
      
      {isOnboarding && (
        <>
          <SpeechBubble />
          <SkipButton />
        </>
      )}
    </>
  );
}
