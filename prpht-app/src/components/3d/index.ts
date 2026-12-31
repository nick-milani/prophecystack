// src/components/3d/index.ts
// Export all 3D components and utilities

// Main 3D head (Web Worker + OffscreenCanvas)
export { Head3D, default as Head3DComponent } from './Head3D';

// Worker-based 3D head
export { Head3DWorker } from './Head3DWorker';

// ASCII fallback version
export { Head3D as Head3DAscii } from './Head3DAscii';

// Complex version (preserved for future optimization)
// export { WireframeHead as WireframeHeadComplex } from './WireframeHeadComplex';

export { HeadExplosion } from './HeadExplosion';
export { useHead3D, BOREDOM_INSULTS } from './useHead3D';
export { TypingDetector } from './TypingDetector';
export type { HeadState, HeadStateConfig } from './HeadStateManager';
export { 
  STATE_CONFIGS, 
  mapAgentEventToHeadState,
  interpolateConfigs,
} from './HeadStateManager';
export {
  createWireframeMaterial,
  createBasicWireframeMaterial,
  updateShaderUniforms,
  HEAD_COLORS,
} from './WireframeShader';

// Simple wireframe head module (Ed Catmull style)
export { WireframeHead } from './WireframeHead';
export type { HeadState as WireframeHeadState, CameraPreset, WireframeHeadOptions } from './WireframeHead';
