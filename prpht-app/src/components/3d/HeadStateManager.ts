// src/components/3d/HeadStateManager.ts
// State machine for the 3D AI assistant head

export type HeadState = 
  | 'idle'      // Default, subtle breathing animation
  | 'listening' // Subtle glow/pulse while waiting for user input
  | 'bored'     // User typing too long - impatient/annoyed animation
  | 'thinking'  // Slow head rotation, wireframe shimmer
  | 'speaking'  // Slight head movement, active animation
  | 'error'     // Distinct error animation (red tint)
  | 'sleep';    // Minimal/no animation (long idle)

export interface HeadStateConfig {
  animationSpeed: number;
  glowIntensity: number;
  wireframeColor: string;
  headRotation: { x: number; y: number; z: number };
  pulseFrequency?: number;
  breathingAmplitude?: number;
}

export const STATE_CONFIGS: Record<HeadState, HeadStateConfig> = {
  idle: {
    animationSpeed: 0.5,
    glowIntensity: 0.3,
    wireframeColor: '#00ff41', // Matrix green (primary)
    headRotation: { x: 0, y: 0, z: 0 },
    pulseFrequency: 2,
    breathingAmplitude: 0.02,
  },
  listening: {
    animationSpeed: 0.8,
    glowIntensity: 0.5,
    wireframeColor: '#00ff41', // Matrix green
    headRotation: { x: 0.1, y: 0, z: 0 }, // Slight forward tilt (attentive)
    pulseFrequency: 3,
    breathingAmplitude: 0.03,
  },
  bored: {
    animationSpeed: 0.3,
    glowIntensity: 0.4,
    wireframeColor: '#ffba0a', // Warning yellow/orange
    headRotation: { x: -0.1, y: 0.2, z: 0.1 }, // Looking away, impatient
    pulseFrequency: 1,
    breathingAmplitude: 0.015,
    // Special: Add eye-roll animation, exasperated head shakes
  },
  thinking: {
    animationSpeed: 1.2,
    glowIntensity: 0.6,
    wireframeColor: '#39ff14', // Bright green (accent-hover)
    headRotation: { x: 0, y: 0.3, z: 0 }, // Slow rotation
    pulseFrequency: 4,
    breathingAmplitude: 0.025,
  },
  speaking: {
    animationSpeed: 1.5,
    glowIntensity: 0.8,
    wireframeColor: '#39ff14', // Bright green
    headRotation: { x: 0.05, y: 0.1, z: 0 },
    pulseFrequency: 5,
    breathingAmplitude: 0.04,
  },
  error: {
    animationSpeed: 2,
    glowIntensity: 1,
    wireframeColor: '#ff4d6d', // Error red
    headRotation: { x: 0, y: 0, z: 0.05 },
    pulseFrequency: 8,
    breathingAmplitude: 0.05,
  },
  sleep: {
    animationSpeed: 0.2,
    glowIntensity: 0.1,
    wireframeColor: '#9a9ab5', // Text secondary (muted)
    headRotation: { x: 0.2, y: 0, z: 0 }, // Tilted down
    pulseFrequency: 0.5,
    breathingAmplitude: 0.01,
  },
};

// Map agent events to head states
export function mapAgentEventToHeadState(event: string): HeadState {
  switch (event) {
    case 'user_typing':
      return 'listening';
    case 'user_typing_long':
      return 'bored';
    case 'generating':
    case 'tool_calling':
      return 'thinking';
    case 'streaming_response':
      return 'speaking';
    case 'error':
      return 'error';
    case 'idle_timeout':
      return 'sleep';
    default:
      return 'idle';
  }
}

// Calculate interpolated config for smooth transitions
export function interpolateConfigs(
  from: HeadStateConfig,
  to: HeadStateConfig,
  progress: number
): HeadStateConfig {
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  
  return {
    animationSpeed: lerp(from.animationSpeed, to.animationSpeed, progress),
    glowIntensity: lerp(from.glowIntensity, to.glowIntensity, progress),
    wireframeColor: to.wireframeColor, // Color snaps (could be lerped with color math)
    headRotation: {
      x: lerp(from.headRotation.x, to.headRotation.x, progress),
      y: lerp(from.headRotation.y, to.headRotation.y, progress),
      z: lerp(from.headRotation.z, to.headRotation.z, progress),
    },
    pulseFrequency: lerp(from.pulseFrequency ?? 2, to.pulseFrequency ?? 2, progress),
    breathingAmplitude: lerp(from.breathingAmplitude ?? 0.02, to.breathingAmplitude ?? 0.02, progress),
  };
}
