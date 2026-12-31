// src/components/3d/WireframeShader.ts
// Custom neon wireframe shader for the 3D head

import * as THREE from 'three';

// Create wireframe material with configurable color and glow
export function createWireframeMaterial(color: string = '#00ff41', glowIntensity: number = 0.5) {
  return new THREE.ShaderMaterial({
    uniforms: {
      color: { value: new THREE.Color(color) },
      glowIntensity: { value: glowIntensity },
      time: { value: 0 },
      opacity: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vPosition;
      varying vec3 vNormal;
      
      void main() {
        vPosition = position;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform float glowIntensity;
      uniform float time;
      uniform float opacity;
      varying vec3 vPosition;
      varying vec3 vNormal;
      
      void main() {
        // Pulsing glow effect
        float pulse = sin(time * 2.0) * 0.15 + 0.85;
        
        // Scanline effect (subtle horizontal lines)
        float scanline = sin(vPosition.y * 50.0 + time * 3.0) * 0.05 + 0.95;
        
        // Edge glow based on view angle (Fresnel-like effect)
        vec3 viewDir = normalize(cameraPosition - vPosition);
        float edgeFactor = 1.0 - abs(dot(vNormal, viewDir));
        float edgeGlow = pow(edgeFactor, 2.0) * 0.5;
        
        // Combine effects
        vec3 glowColor = color * glowIntensity * pulse * scanline;
        glowColor += color * edgeGlow;
        
        gl_FragColor = vec4(glowColor, opacity);
      }
    `,
    wireframe: true,
    transparent: true,
    side: THREE.DoubleSide,
  });
}

// Update shader uniforms
export function updateShaderUniforms(
  material: THREE.ShaderMaterial,
  time: number,
  color?: string,
  glowIntensity?: number
) {
  if (material.uniforms) {
    material.uniforms.time.value = time;
    if (color) {
      material.uniforms.color.value = new THREE.Color(color);
    }
    if (glowIntensity !== undefined) {
      material.uniforms.glowIntensity.value = glowIntensity;
    }
  }
}

// Color constants matching the app's color scheme
export const HEAD_COLORS = {
  primary: '#00ff41',      // Matrix green
  accent: '#39ff14',       // Bright green (hover/active)
  error: '#ff4d6d',        // Error red
  warning: '#ffba0a',      // Warning yellow
  muted: '#9a9ab5',        // Sleep/inactive
  success: '#00f7a0',      // Success teal
} as const;

// Alternative: Simple basic material for better performance on low-end devices
export function createBasicWireframeMaterial(color: string = '#00ff41') {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(color),
    wireframe: true,
    transparent: true,
    opacity: 0.9,
  });
}
