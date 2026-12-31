/**
 * head-worker.ts - Web Worker for 3D Head Rendering
 * 
 * Loads the HeadRef.glb model and renders it as wireframe.
 * Runs entirely off the main thread using OffscreenCanvas.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// ============================================================================
// TYPES
// ============================================================================

type HeadState = 'idle' | 'listening' | 'thinking' | 'speaking';

interface WorkerMessage {
  type: 'init' | 'setState' | 'setCamera' | 'resize' | 'dispose' | 'rotate' | 'scalePop';
  canvas?: OffscreenCanvas;
  width?: number;
  height?: number;
  state?: HeadState;
  camera?: string;
  pixelRatio?: number;
  baseUrl?: string;
  deltaX?: number;
  deltaY?: number;
}

// ============================================================================
// CAMERA PRESETS
// ============================================================================

const CAMERA_PRESETS: Record<string, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0, 4),
  threeQuarterLeft: new THREE.Vector3(-2, 0.5, 3),
  threeQuarterRight: new THREE.Vector3(2, 0.5, 3),
  profile: new THREE.Vector3(-4, 0, 0),
};

// ============================================================================
// GLOBAL STATE
// ============================================================================

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let headGroup: THREE.Group | null = null;

let wireframeMaterial: THREE.LineBasicMaterial | null = null;

// Morph target animation (if GLB has them)
const morphMeshes: THREE.Mesh[] = [];

let currentState: HeadState = 'idle';
let targetCameraPosition = new THREE.Vector3(-2, 0.5, 3);
let time = 0;
let animationId: number | null = null;

// Color cycling for thinking state
const BASE_COLOR = new THREE.Color(0x00FF41); // Matrix green
const thinkingColor = new THREE.Color();
let colorCycleTime = 0;

// User-controlled rotation (from dragging)
let userRotationY = 0;
let userRotationX = 0;

// Scale pop animation (multiplier on top of base scale)
let baseScale = 1; // Set when model loads
let scaleMultiplier = 1;
let targetScaleMultiplier = 1;

const geometries: THREE.BufferGeometry[] = [];
const materials: THREE.Material[] = [];

// ============================================================================
// LOAD GLB MODEL
// ============================================================================

let baseUrl = '';

async function loadHeadModel(): Promise<THREE.Group> {
  const loader = new GLTFLoader();
  const modelUrl = baseUrl + '/HeadRef.glb';
  
  console.log('[HeadWorker] Loading from:', modelUrl);
  
  return new Promise((resolve, reject) => {
    loader.load(
      modelUrl,
      (gltf) => {
        console.log('[HeadWorker] GLB loaded successfully');
        
        // Check for animations in the GLB
        if (gltf.animations && gltf.animations.length > 0) {
          console.log('[HeadWorker] Found animations:', gltf.animations.map(a => a.name));
        }
        
        const group = new THREE.Group();
        
        // First, update all world matrices
        gltf.scene.updateMatrixWorld(true);
        
        // Collect all meshes with their world transforms baked in
        gltf.scene.traverse((child) => {
          if (child instanceof THREE.Mesh && child.geometry) {
            console.log('[HeadWorker] Processing mesh:', child.name);
            
            // Check for morph targets
            if (child.geometry.morphAttributes && Object.keys(child.geometry.morphAttributes).length > 0) {
              console.log('[HeadWorker] Found morph targets on', child.name, ':', Object.keys(child.geometry.morphAttributes));
              // Keep reference to mesh with morph targets
              morphMeshes.push(child);
            }
            
            // Clone geometry so we can modify it
            const geometry = child.geometry.clone();
            
            // Bake the world transform into the geometry
            geometry.applyMatrix4(child.matrixWorld);
            
            geometries.push(geometry);
            
            // Create wireframe - use WireframeGeometry to show all edges
            const wireGeo = new THREE.WireframeGeometry(geometry);
            geometries.push(wireGeo);
            
            const wireframe = new THREE.LineSegments(wireGeo, wireframeMaterial!);
            group.add(wireframe);
          }
        });
        
        // Log what we found
        if (morphMeshes.length > 0) {
          console.log('[HeadWorker] Model has', morphMeshes.length, 'meshes with morph targets');
        } else {
          console.log('[HeadWorker] No morph targets found in model');
        }
        
        if (group.children.length === 0) {
          console.warn('[HeadWorker] No meshes found in GLB');
          reject(new Error('No meshes in GLB'));
          return;
        }
        
        // Compute bounding box BEFORE any transforms
        const box = new THREE.Box3().setFromObject(group);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        
        console.log('[HeadWorker] Model center:', center.x, center.y, center.z);
        console.log('[HeadWorker] Model size:', size.x, size.y, size.z);
        
        // Create a wrapper to apply transforms cleanly
        const wrapper = new THREE.Group();
        wrapper.add(group);
        
        // Move group so center is at origin
        group.position.set(-center.x, -center.y, -center.z);
        
        // Scale to fit nicely in view (target ~2.5 units for the largest dimension - bigger!)
        const maxDim = Math.max(size.x, size.y, size.z);
        if (maxDim > 0) {
          const scale = 2.5 / maxDim;
          wrapper.scale.setScalar(scale);
          baseScale = scale; // Store for animation multiplier
          console.log('[HeadWorker] Applied scale:', scale, '(maxDim was', maxDim, ')');
        }
        
        resolve(wrapper);
      },
      (progress) => {
        if (progress.total > 0) {
          console.log('[HeadWorker] Loading:', Math.round((progress.loaded / progress.total) * 100) + '%');
        }
      },
      (error) => {
        console.error('[HeadWorker] Failed to load GLB:', error);
        reject(error);
      }
    );
  });
}

// ============================================================================
// FALLBACK: Procedural head if GLB fails
// ============================================================================

function createFallbackHead(): THREE.Group {
  console.log('[HeadWorker] Creating fallback procedural head');
  const group = new THREE.Group();
  
  // Simple sphere head
  const headGeo = new THREE.SphereGeometry(1, 32, 24);
  geometries.push(headGeo);
  
  const wireGeo = new THREE.WireframeGeometry(headGeo);
  geometries.push(wireGeo);
  
  const wireframe = new THREE.LineSegments(wireGeo, wireframeMaterial!);
  group.add(wireframe);
  
  // Add simple eye indications
  for (const side of [-1, 1]) {
    const eyeGeo = new THREE.SphereGeometry(0.15, 12, 8);
    eyeGeo.translate(side * 0.35, 0.2, 0.85);
    geometries.push(eyeGeo);
    
    const eyeWire = new THREE.WireframeGeometry(eyeGeo);
    geometries.push(eyeWire);
    
    const eye = new THREE.LineSegments(eyeWire, wireframeMaterial!);
    group.add(eye);
  }
  
  // Mouth
  const mouthGeo = new THREE.TorusGeometry(0.25, 0.05, 8, 16, Math.PI);
  mouthGeo.rotateX(Math.PI);
  mouthGeo.translate(0, -0.3, 0.85);
  geometries.push(mouthGeo);
  
  const mouthWire = new THREE.WireframeGeometry(mouthGeo);
  geometries.push(mouthWire);
  
  const mouth = new THREE.LineSegments(mouthWire, wireframeMaterial!);
  group.add(mouth);
  
  return group;
}

// ============================================================================
// ANIMATION LOOP
// ============================================================================

function animate(): void {
  if (!renderer || !scene || !camera || !headGroup) return;
  
  time += 0.016;
  
  // Smooth camera transition
  camera.position.lerp(targetCameraPosition, 0.05);
  camera.lookAt(0, 0, 0);
  
  // Smooth scale transition (for pop effect) - multiplier on base scale
  scaleMultiplier += (targetScaleMultiplier - scaleMultiplier) * 0.15;
  
  // Add breathing/pulse effect during thinking
  let scalePulse = 0;
  if (currentState === 'thinking') {
    scalePulse = Math.sin(time * 2) * 0.03; // Subtle 3% pulse
  }
  
  headGroup.scale.setScalar(baseScale * scaleMultiplier * (1 + scalePulse));
  
  // Decay target scale multiplier back to 1
  targetScaleMultiplier += (1 - targetScaleMultiplier) * 0.05;
  
  // Slowly decay user rotation back to 0 (spring back effect)
  userRotationY *= 0.98;
  userRotationX *= 0.98;
  
  // Base rotation from state animations + user rotation
  let baseRotY = userRotationY;
  let baseRotX = userRotationX;
  let baseRotZ = 0;
  let posY = 0;
  
  // State animations (additive to user rotation)
  switch (currentState) {
    case 'idle':
      baseRotY += Math.sin(time * 0.3) * 0.1;
      baseRotX += Math.sin(time * 0.2) * 0.02;
      // Return to base color
      if (wireframeMaterial) {
        wireframeMaterial.color.lerp(BASE_COLOR, 0.05);
      }
      break;
      
    case 'listening':
      baseRotY += Math.sin(time * 0.5) * 0.05;
      baseRotX += -0.05 + Math.sin(time * 2) * 0.02;
      posY = Math.sin(time * 1.5) * 0.02;
      // Return to base color
      if (wireframeMaterial) {
        wireframeMaterial.color.lerp(BASE_COLOR, 0.05);
      }
      break;
      
    case 'thinking':
      baseRotY += Math.sin(time * 0.4) * 0.15;
      baseRotZ = Math.sin(time * 0.6) * 0.05;
      baseRotX += Math.sin(time * 0.3) * 0.05;
      
      // Color cycling - smooth rainbow effect
      if (wireframeMaterial) {
        colorCycleTime += 0.02;
        
        // Cycle through hues (0-1) with a nice speed
        const hue = (colorCycleTime * 0.5) % 1;
        
        // High saturation, varying lightness for pulse effect
        const saturation = 0.9;
        const lightness = 0.5 + Math.sin(colorCycleTime * 3) * 0.15;
        
        thinkingColor.setHSL(hue, saturation, lightness);
        wireframeMaterial.color.copy(thinkingColor);
      }
      break;
      
    case 'speaking':
      baseRotX += Math.sin(time * 6) * 0.03;
      baseRotY += Math.sin(time * 0.8) * 0.08;
      posY = Math.sin(time * 4) * 0.01;
      // Return to base color
      if (wireframeMaterial) {
        wireframeMaterial.color.lerp(BASE_COLOR, 0.05);
      }
      break;
  }
  
  headGroup.rotation.y = baseRotY;
  headGroup.rotation.x = baseRotX;
  headGroup.rotation.z = baseRotZ;
  headGroup.position.y = posY;
  
  renderer.render(scene, camera);
  animationId = requestAnimationFrame(animate);
}

// ============================================================================
// MESSAGE HANDLER
// ============================================================================

self.onmessage = async (e: MessageEvent<WorkerMessage>) => {
  const { type, canvas, width, height, state, camera: cameraPreset, pixelRatio, baseUrl: msgBaseUrl } = e.data;
  
  if (msgBaseUrl) {
    baseUrl = msgBaseUrl;
  }
  
  console.log('[HeadWorker] Received message:', type);
  
  switch (type) {
    case 'init':
      if (!canvas) {
        console.error('[HeadWorker] No canvas provided');
        return;
      }
      
      try {
        console.log('[HeadWorker] Creating renderer...');
        
        renderer = new THREE.WebGLRenderer({
          canvas: canvas as unknown as HTMLCanvasElement,
          antialias: true,
          alpha: true,
        });
        renderer.setPixelRatio(pixelRatio || 1);
        renderer.setClearColor(0x000000, 0);
        renderer.setSize(width || 400, height || 400, false);
        
        console.log('[HeadWorker] Creating scene...');
        
        scene = new THREE.Scene();
        
        // Camera - wider FOV to capture full head
        const aspect = (width || 400) / (height || 400);
        camera = new THREE.PerspectiveCamera(55, aspect, 0.1, 100);
        camera.position.copy(targetCameraPosition);
        camera.lookAt(0, 0, 0);
        
        // Wireframe material - Matrix green
        wireframeMaterial = new THREE.LineBasicMaterial({
          color: 0x00FF41,
          linewidth: 1,
        });
        materials.push(wireframeMaterial);
        
        console.log('[HeadWorker] Loading GLB model...');
        
        try {
          headGroup = await loadHeadModel();
          console.log('[HeadWorker] GLB model loaded with', headGroup.children.length, 'wireframe meshes');
        } catch (loadError) {
          console.warn('[HeadWorker] GLB load failed, using fallback:', loadError);
          headGroup = createFallbackHead();
        }

        scene.add(headGroup);

        console.log('[HeadWorker] Starting animation...');
        
        animate();
        
        console.log('[HeadWorker] Sending ready message');
        self.postMessage({ type: 'ready' });
      } catch (err) {
        console.error('[HeadWorker] Init error:', err);
      }
      break;
      
    case 'setState':
      if (state) currentState = state;
      break;
      
    case 'setCamera':
      if (cameraPreset && CAMERA_PRESETS[cameraPreset]) {
        targetCameraPosition = CAMERA_PRESETS[cameraPreset].clone();
      }
      break;
      
    case 'resize':
      if (renderer && camera && width && height) {
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      break;
      
    case 'rotate':
      // Horizontal inverted, vertical normal
      if (e.data.deltaX !== undefined) {
        userRotationY += e.data.deltaX; // Drag left = look right
      }
      if (e.data.deltaY !== undefined) {
        userRotationX += e.data.deltaY; // Drag up = tilt up
        // Clamp vertical rotation
        userRotationX = Math.max(-0.5, Math.min(0.5, userRotationX));
      }
      break;
      
    case 'scalePop':
      // Trigger a scale pop effect (15% larger then back to normal)
      targetScaleMultiplier = 1.15;
      break;
      
    case 'dispose':
      if (animationId) cancelAnimationFrame(animationId);
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
      renderer?.dispose();
      break;
  }
};

export {};
