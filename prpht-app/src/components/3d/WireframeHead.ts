/**
 * WireframeHead.ts - Ed Catmull Style with Catmull-Rom Curves
 * 
 * Smooth, organic wireframe head using Catmull-Rom splines throughout.
 * Named after Ed Catmull - pioneer of computer graphics.
 */

import * as THREE from 'three';

// ============================================================================
// TYPES
// ============================================================================

export type HeadState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type CameraPreset = 'front' | 'threeQuarterLeft' | 'threeQuarterRight' | 'profile';

export interface WireframeHeadOptions {
  wireframeColor?: number;
  fillOpacity?: number;
  enableFill?: boolean;
}

// ============================================================================
// CAMERA PRESETS
// ============================================================================

const CAMERA_PRESETS: Record<CameraPreset, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0, 3),
  threeQuarterLeft: new THREE.Vector3(-1.5, 0.3, 2.5),
  threeQuarterRight: new THREE.Vector3(1.5, 0.3, 2.5),
  profile: new THREE.Vector3(-3, 0, 0),
};

// ============================================================================
// GEOMETRY CREATION HELPERS
// ============================================================================

/**
 * Create a smooth head profile using Catmull-Rom curve
 * Returns Vector2 points for LatheGeometry
 */
function createHeadProfile(): THREE.Vector2[] {
  // Key points defining the head silhouette (x = radius, y = height)
  const controlPoints = [
    new THREE.Vector2(0.0, 1.1),    // Crown top
    new THREE.Vector2(0.3, 1.05),   // Upper skull
    new THREE.Vector2(0.55, 0.9),   // Mid skull
    new THREE.Vector2(0.75, 0.6),   // Temple
    new THREE.Vector2(0.85, 0.3),   // Upper cheek
    new THREE.Vector2(0.9, 0.0),    // Cheekbone (widest)
    new THREE.Vector2(0.85, -0.25), // Lower cheek
    new THREE.Vector2(0.75, -0.45), // Jaw
    new THREE.Vector2(0.55, -0.6),  // Lower jaw
    new THREE.Vector2(0.3, -0.72),  // Chin sides
    new THREE.Vector2(0.0, -0.8),   // Chin bottom
  ];
  
  // Create a Catmull-Rom curve in 2D (we'll use x,y as radius,height)
  const curve3D = new THREE.CatmullRomCurve3(
    controlPoints.map(p => new THREE.Vector3(p.x, p.y, 0))
  );
  
  // Sample the curve for smooth result
  const points3D = curve3D.getPoints(24);
  return points3D.map(p => new THREE.Vector2(p.x, p.y));
}

/**
 * Create a smooth nose profile using Catmull-Rom
 */
function createNoseGeometry(): THREE.BufferGeometry {
  // Nose profile curve
  const noseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.15, 0.85),    // Bridge top
    new THREE.Vector3(0, 0.05, 0.95),    // Bridge mid
    new THREE.Vector3(0, -0.05, 1.05),   // Tip
    new THREE.Vector3(0, -0.12, 0.95),   // Under tip
    new THREE.Vector3(0, -0.15, 0.85),   // Base
  ]);
  
  // Create tube along nose curve
  return new THREE.TubeGeometry(noseCurve, 12, 0.06, 8, false);
}

/**
 * Create eye socket and eyeball
 */
function createEye(isLeft: boolean): THREE.Group {
  const eyeGroup = new THREE.Group();
  const side = isLeft ? -1 : 1;
  
  // Eyeball - simple sphere
  const eyeballGeo = new THREE.SphereGeometry(0.1, 12, 8);
  const eyeball = new THREE.Mesh(eyeballGeo);
  eyeball.position.set(0, 0, 0);
  eyeGroup.add(eyeball);
  
  // Iris - smaller torus for detail
  const irisGeo = new THREE.TorusGeometry(0.05, 0.015, 6, 12);
  const iris = new THREE.Mesh(irisGeo);
  iris.position.set(0, 0, 0.08);
  eyeGroup.add(iris);
  
  // Pupil - tiny sphere
  const pupilGeo = new THREE.SphereGeometry(0.025, 6, 4);
  const pupil = new THREE.Mesh(pupilGeo);
  pupil.position.set(0, 0, 0.09);
  eyeGroup.add(pupil);
  
  // Position the eye
  eyeGroup.position.set(side * 0.3, 0.15, 0.8);
  
  return eyeGroup;
}

/**
 * Create smooth eyebrow using Catmull-Rom
 */
function createEyebrow(isLeft: boolean): THREE.BufferGeometry {
  const side = isLeft ? -1 : 1;
  
  // Eyebrow curve - arched
  const browCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.45, 0.28, 0.75),
    new THREE.Vector3(side * 0.35, 0.38, 0.82),
    new THREE.Vector3(side * 0.25, 0.4, 0.84),
    new THREE.Vector3(side * 0.15, 0.36, 0.82),
    new THREE.Vector3(side * 0.08, 0.3, 0.78),
  ]);
  
  return new THREE.TubeGeometry(browCurve, 12, 0.025, 6, false);
}

/**
 * Create mouth curve - can be animated
 */
function createMouthCurve(openAmount: number = 0): THREE.BufferGeometry {
  // Smile curve with adjustable opening
  const mouthCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.35, -0.35, 0.8),
    new THREE.Vector3(-0.2, -0.32 - openAmount * 0.5, 0.88),
    new THREE.Vector3(0, -0.3 - openAmount, 0.9),
    new THREE.Vector3(0.2, -0.32 - openAmount * 0.5, 0.88),
    new THREE.Vector3(0.35, -0.35, 0.8),
  ]);
  
  return new THREE.TubeGeometry(mouthCurve, 16, 0.02, 6, false);
}

/**
 * Create upper lip curve
 */
function createUpperLip(): THREE.BufferGeometry {
  const lipCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.3, -0.28, 0.82),
    new THREE.Vector3(-0.15, -0.25, 0.88),
    new THREE.Vector3(0, -0.22, 0.9),  // Cupid's bow peak
    new THREE.Vector3(0.15, -0.25, 0.88),
    new THREE.Vector3(0.3, -0.28, 0.82),
  ]);
  
  return new THREE.TubeGeometry(lipCurve, 12, 0.015, 6, false);
}

/**
 * Create hair strand using Catmull-Rom
 */
function createHairStrand(
  startPoint: THREE.Vector3,
  direction: THREE.Vector3,
  length: number,
  curl: number
): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  const segments = 4;
  
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const point = startPoint.clone();
    
    // Move along direction
    point.add(direction.clone().multiplyScalar(t * length));
    
    // Add some curl/wave
    point.x += Math.sin(t * Math.PI * curl) * 0.05;
    point.z += Math.cos(t * Math.PI * curl) * 0.03;
    
    points.push(point);
  }
  
  const hairCurve = new THREE.CatmullRomCurve3(points);
  return new THREE.TubeGeometry(hairCurve, 8, 0.02, 4, false);
}

/**
 * Create beret using smooth curves
 */
function createBeret(): THREE.Group {
  const beretGroup = new THREE.Group();
  
  // Beret profile - smooth dome
  const beretProfile = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.5, 0.05, 0),
    new THREE.Vector3(0.55, 0.15, 0),
    new THREE.Vector3(0.45, 0.22, 0),
    new THREE.Vector3(0.2, 0.25, 0),
    new THREE.Vector3(0, 0.26, 0),
  ]);
  
  const profilePoints = beretProfile.getPoints(16).map(p => new THREE.Vector2(p.x, p.y));
  const beretGeo = new THREE.LatheGeometry(profilePoints, 24);
  
  const beret = new THREE.Mesh(beretGeo);
  beretGroup.add(beret);
  
  // Stem on top
  const stemGeo = new THREE.SphereGeometry(0.04, 6, 4);
  const stem = new THREE.Mesh(stemGeo);
  stem.position.set(0, 0.28, 0);
  beretGroup.add(stem);
  
  return beretGroup;
}

// ============================================================================
// WIREFRAME HEAD CLASS
// ============================================================================

export class WireframeHead {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  
  private headGroup: THREE.Group;
  private mouthMesh: THREE.LineSegments | null = null;
  private mouthGeo: THREE.BufferGeometry | null = null;
  
  private wireframeMaterial: THREE.LineBasicMaterial;
  private fillMaterial: THREE.MeshBasicMaterial;
  
  private state: HeadState = 'idle';
  private time = 0;
  private disposed = false;
  
  private currentCameraPreset: CameraPreset = 'threeQuarterLeft';
  private targetCameraPosition: THREE.Vector3;
  
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private enableFill: boolean;

  constructor(canvas: HTMLCanvasElement, options: WireframeHeadOptions = {}) {
    const {
      wireframeColor = 0x00FF41,
      fillOpacity = 0.05,
      enableFill = true,
    } = options;
    
    this.enableFill = enableFill;

    // Renderer - transparent background
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);

    // Scene
    this.scene = new THREE.Scene();

    // Camera
    const aspect = canvas.clientWidth / canvas.clientHeight || 1;
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 100);
    this.targetCameraPosition = CAMERA_PRESETS.threeQuarterLeft.clone();
    this.camera.position.copy(this.targetCameraPosition);
    this.camera.lookAt(0, 0, 0);

    // Materials
    this.wireframeMaterial = new THREE.LineBasicMaterial({
      color: wireframeColor,
      linewidth: 1,
    });
    this.materials.push(this.wireframeMaterial);
    
    this.fillMaterial = new THREE.MeshBasicMaterial({
      color: wireframeColor,
      transparent: true,
      opacity: fillOpacity,
      side: THREE.DoubleSide,
    });
    this.materials.push(this.fillMaterial);

    // Build the head
    this.headGroup = new THREE.Group();
    this.buildHead();
    this.scene.add(this.headGroup);
    
    this.resize();
  }

  private addWireframe(geo: THREE.BufferGeometry, parent: THREE.Group): void {
    this.geometries.push(geo);
    
    if (this.enableFill) {
      const fill = new THREE.Mesh(geo, this.fillMaterial);
      parent.add(fill);
    }
    
    const wireGeo = new THREE.WireframeGeometry(geo);
    this.geometries.push(wireGeo);
    const wire = new THREE.LineSegments(wireGeo, this.wireframeMaterial);
    parent.add(wire);
  }

  private buildHead(): void {
    // 1. HEAD - Smooth profile using Catmull-Rom
    const headProfile = createHeadProfile();
    const headGeo = new THREE.LatheGeometry(headProfile, 32);
    this.addWireframe(headGeo, this.headGroup);
    
    // 2. NOSE - Smooth tube
    const noseGeo = createNoseGeometry();
    this.addWireframe(noseGeo, this.headGroup);
    
    // 3. EYES
    for (const isLeft of [true, false]) {
      const eyeGroup = createEye(isLeft);
      
      for (const child of eyeGroup.children) {
        if (child instanceof THREE.Mesh) {
          const geo = child.geometry;
          this.geometries.push(geo);
          
          if (this.enableFill) {
            const fill = new THREE.Mesh(geo.clone(), this.fillMaterial);
            fill.position.copy(child.position);
            eyeGroup.add(fill);
          }
          
          const wireGeo = new THREE.WireframeGeometry(geo);
          this.geometries.push(wireGeo);
          const wire = new THREE.LineSegments(wireGeo, this.wireframeMaterial);
          wire.position.copy(child.position);
          eyeGroup.add(wire);
        }
      }
      
      this.headGroup.add(eyeGroup);
    }
    
    // 4. EYEBROWS
    for (const isLeft of [true, false]) {
      const browGeo = createEyebrow(isLeft);
      this.addWireframe(browGeo, this.headGroup);
    }
    
    // 5. MOUTH (animated)
    this.mouthGeo = createMouthCurve(0);
    this.geometries.push(this.mouthGeo);
    const mouthWireGeo = new THREE.WireframeGeometry(this.mouthGeo);
    this.geometries.push(mouthWireGeo);
    this.mouthMesh = new THREE.LineSegments(mouthWireGeo, this.wireframeMaterial);
    this.headGroup.add(this.mouthMesh);
    
    // 6. UPPER LIP
    const upperLipGeo = createUpperLip();
    this.addWireframe(upperLipGeo, this.headGroup);
    
    // 7. HAIR - Multiple strands using Catmull-Rom curves
    const hairConfigs = [
      // Left side
      { start: new THREE.Vector3(-0.7, 0.6, 0.3), dir: new THREE.Vector3(-0.3, 0.4, -0.2), len: 0.4, curl: 1.5 },
      { start: new THREE.Vector3(-0.75, 0.4, 0.2), dir: new THREE.Vector3(-0.4, 0.3, -0.1), len: 0.45, curl: 1.2 },
      { start: new THREE.Vector3(-0.8, 0.2, 0.1), dir: new THREE.Vector3(-0.4, 0.2, 0), len: 0.4, curl: 1.8 },
      { start: new THREE.Vector3(-0.75, 0, 0), dir: new THREE.Vector3(-0.3, 0.1, 0.1), len: 0.35, curl: 1.3 },
      // Right side (mirrored)
      { start: new THREE.Vector3(0.7, 0.6, 0.3), dir: new THREE.Vector3(0.3, 0.4, -0.2), len: 0.4, curl: 1.5 },
      { start: new THREE.Vector3(0.75, 0.4, 0.2), dir: new THREE.Vector3(0.4, 0.3, -0.1), len: 0.45, curl: 1.2 },
      { start: new THREE.Vector3(0.8, 0.2, 0.1), dir: new THREE.Vector3(0.4, 0.2, 0), len: 0.4, curl: 1.8 },
      { start: new THREE.Vector3(0.75, 0, 0), dir: new THREE.Vector3(0.3, 0.1, 0.1), len: 0.35, curl: 1.3 },
      // Top/back
      { start: new THREE.Vector3(-0.3, 0.95, -0.2), dir: new THREE.Vector3(-0.2, 0.3, -0.3), len: 0.35, curl: 1.0 },
      { start: new THREE.Vector3(0, 1.0, -0.3), dir: new THREE.Vector3(0, 0.3, -0.4), len: 0.3, curl: 0.8 },
      { start: new THREE.Vector3(0.3, 0.95, -0.2), dir: new THREE.Vector3(0.2, 0.3, -0.3), len: 0.35, curl: 1.0 },
    ];
    
    for (const cfg of hairConfigs) {
      const hairGeo = createHairStrand(cfg.start, cfg.dir.normalize(), cfg.len, cfg.curl);
      this.addWireframe(hairGeo, this.headGroup);
    }
    
    // 8. BERET
    const beretGroup = createBeret();
    beretGroup.position.set(0.1, 0.85, 0);
    beretGroup.rotation.set(0.1, 0, 0.25); // Tilted
    
    for (const child of beretGroup.children) {
      if (child instanceof THREE.Mesh) {
        const geo = child.geometry;
        this.geometries.push(geo);
        
        if (this.enableFill) {
          const fill = new THREE.Mesh(geo.clone(), this.fillMaterial);
          fill.position.copy(child.position);
          beretGroup.add(fill);
        }
        
        const wireGeo = new THREE.WireframeGeometry(geo);
        this.geometries.push(wireGeo);
        const wire = new THREE.LineSegments(wireGeo, this.wireframeMaterial);
        wire.position.copy(child.position);
        beretGroup.add(wire);
      }
    }
    
    this.headGroup.add(beretGroup);
  }

  private updateMouth(openAmount: number): void {
    if (!this.mouthMesh) return;
    
    // Remove old mouth
    this.headGroup.remove(this.mouthMesh);
    
    // Create new mouth geometry
    const newMouthGeo = createMouthCurve(openAmount);
    const newWireGeo = new THREE.WireframeGeometry(newMouthGeo);
    this.mouthMesh = new THREE.LineSegments(newWireGeo, this.wireframeMaterial);
    this.headGroup.add(this.mouthMesh);
    
    // Track for disposal
    this.geometries.push(newMouthGeo, newWireGeo);
  }

  setState(state: HeadState): void {
    this.state = state;
  }

  getState(): HeadState {
    return this.state;
  }

  setCameraPreset(preset: CameraPreset): void {
    this.currentCameraPreset = preset;
    this.targetCameraPosition = CAMERA_PRESETS[preset].clone();
  }

  getCameraPreset(): CameraPreset {
    return this.currentCameraPreset;
  }

  resize(): void {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    if (canvas.width !== width || canvas.height !== height) {
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height || 1;
      this.camera.updateProjectionMatrix();
    }
  }

  render(dt: number): void {
    if (this.disposed) return;

    this.time += dt;

    // Smooth camera transition
    this.camera.position.lerp(this.targetCameraPosition, 0.08);
    this.camera.lookAt(0, 0, 0);

    // Animations based on state
    switch (this.state) {
      case 'idle':
        // Gentle breathing/floating motion
        this.headGroup.rotation.y = Math.sin(this.time * 0.3) * 0.08;
        this.headGroup.rotation.x = Math.sin(this.time * 0.2) * 0.02;
        this.headGroup.position.y = Math.sin(this.time * 0.5) * 0.02;
        break;
        
      case 'listening':
        // Lean forward, attentive bob
        this.headGroup.rotation.x = -0.08 + Math.sin(this.time * 2) * 0.02;
        this.headGroup.rotation.y = Math.sin(this.time * 0.5) * 0.03;
        this.headGroup.position.y = 0;
        break;
        
      case 'thinking':
        // Look around, contemplative
        this.headGroup.rotation.y = Math.sin(this.time * 0.6) * 0.25;
        this.headGroup.rotation.x = Math.sin(this.time * 0.3) * 0.08 + 0.05;
        this.headGroup.position.y = Math.sin(this.time * 0.8) * 0.01;
        break;
        
      case 'speaking':
        // Animated talking with mouth movement
        this.headGroup.rotation.x = Math.sin(this.time * 3) * 0.03;
        this.headGroup.rotation.y = Math.sin(this.time * 0.5) * 0.08;
        this.headGroup.position.y = 0;
        
        // Animate mouth opening/closing
        const mouthOpen = Math.abs(Math.sin(this.time * 8)) * 0.08;
        this.updateMouth(mouthOpen);
        break;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const geo of this.geometries) geo.dispose();
    this.geometries = [];

    for (const mat of this.materials) mat.dispose();
    this.materials = [];

    this.scene.clear();
    this.renderer.dispose();
  }
}

export default WireframeHead;
