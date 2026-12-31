/**
 * WireframeHead.ts
 * 
 * Matrix green wireframe comedian head avatar.
 * Matches reference: big beret, wild hair, huge open smile, visible tongue, crazy eyes.
 * Dense grid-like wireframe, not sparse triangles.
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
// SEEDED PRNG
// ============================================================================

class SeededRandom {
  private seed: number;
  constructor(seed: number = 42) { this.seed = seed; }
  next(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
}

// ============================================================================
// CAMERA PRESETS (3/4 view default like reference)
// ============================================================================

const CAMERA_PRESETS: Record<CameraPreset, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0.1, 3.2),
  threeQuarterLeft: new THREE.Vector3(-1.8, 0.3, 2.4),
  threeQuarterRight: new THREE.Vector3(1.8, 0.3, 2.4),
  profile: new THREE.Vector3(-3.2, 0.1, 0),
};

// ============================================================================
// HEAD PROFILE (Dense LatheGeometry)
// ============================================================================

function createHeadProfile(): THREE.Vector2[] {
  // Exaggerated comedic head shape: rounded cheeks, strong jaw, soft skull
  const points: THREE.Vector2[] = [];
  
  // Top of skull to chin - many points for dense wireframe
  const profile = [
    [0.00, 1.15],  // Crown center
    [0.08, 1.14],
    [0.18, 1.12],
    [0.30, 1.08],
    [0.42, 1.02],
    [0.54, 0.94],  // Upper skull
    [0.64, 0.84],
    [0.72, 0.72],
    [0.78, 0.58],  // Temple
    [0.82, 0.42],
    [0.85, 0.25],
    [0.88, 0.08],  // Cheekbone (widest)
    [0.90, -0.08],
    [0.88, -0.22], // Cheek
    [0.84, -0.35],
    [0.78, -0.46], // Jaw start
    [0.70, -0.56],
    [0.60, -0.64],
    [0.48, -0.72], // Lower jaw
    [0.35, -0.78],
    [0.22, -0.82],
    [0.10, -0.84],
    [0.00, -0.85], // Chin
  ];
  
  for (const [x, y] of profile) {
    points.push(new THREE.Vector2(x, y));
  }
  
  return points;
}

function createHeadGeometry(): THREE.BufferGeometry {
  const profile = createHeadProfile();
  const segments = 64; // Dense wireframe grid
  
  const geometry = new THREE.LatheGeometry(profile, segments);
  
  // Apply facial deformations
  const positions = geometry.attributes.position;
  const vertex = new THREE.Vector3();
  
  for (let i = 0; i < positions.count; i++) {
    vertex.fromBufferAttribute(positions, i);
    
    const x = vertex.x;
    const y = vertex.y;
    const z = vertex.z;
    const r = Math.sqrt(x * x + z * z); // Radial distance
    const angle = Math.atan2(z, x);
    
    // Only deform front-facing vertices
    const isFront = z > 0;
    const frontFactor = Math.max(0, z / r) || 0;
    
    // 1. CHEEKS: Push outward significantly (comedic puffed cheeks)
    const cheekY = -0.1;
    const cheekDist = Math.abs(y - cheekY);
    if (cheekDist < 0.35 && r > 0.5) {
      const cheekFactor = Math.pow(1 - cheekDist / 0.35, 2);
      const cheekPush = 0.12 * cheekFactor;
      vertex.x += cheekPush * Math.sign(x);
      vertex.z += cheekPush * frontFactor * 0.5;
    }
    
    // 2. NOSE: Rounded protruding nose
    const noseY = -0.05;
    const noseDist = Math.sqrt((y - noseY) ** 2 + x ** 2);
    if (z > 0.4 && noseDist < 0.25) {
      const noseFactor = Math.pow(1 - noseDist / 0.25, 2);
      vertex.z += 0.3 * noseFactor;
      // Bulbous tip
      if (y < noseY + 0.08 && y > noseY - 0.1) {
        vertex.z += 0.08 * noseFactor;
        vertex.x *= 1 + 0.15 * noseFactor * (1 - Math.abs(x) * 3);
      }
    }
    
    // 3. BROW RIDGE: Thick forward push
    const browY = 0.28;
    const browDist = Math.abs(y - browY);
    if (z > 0.3 && browDist < 0.12 && Math.abs(x) < 0.6) {
      const browFactor = 1 - browDist / 0.12;
      vertex.z += 0.15 * browFactor;
      vertex.y += 0.04 * browFactor;
    }
    
    // 4. OPEN MOUTH: Carved cavity with lifted corners
    const mouthY = -0.48;
    const mouthWidth = 0.55;
    const mouthHeight = 0.22;
    const mouthDx = Math.abs(x) / mouthWidth;
    const mouthDy = (y - mouthY) / mouthHeight;
    
    if (z > 0.2 && mouthDx < 1 && Math.abs(mouthDy) < 1) {
      const inMouth = mouthDx < 0.85 && mouthDy > -0.7 && mouthDy < 0.5;
      if (inMouth) {
        // Carve inward (mouth cavity)
        const cavityDepth = 0.25 * (1 - mouthDx) * (1 - Math.abs(mouthDy));
        vertex.z -= cavityDepth;
        
        // Inner mouth wall
        if (mouthDx > 0.6) {
          vertex.z -= 0.08 * (1 - mouthDx / 0.85);
        }
      }
      
      // Upper lip arc (smile)
      if (mouthDy > 0.3 && mouthDy < 0.8) {
        const lipFactor = 1 - Math.abs(mouthDy - 0.5) / 0.3;
        vertex.z += 0.06 * lipFactor * (1 - mouthDx);
        vertex.y += 0.03 * lipFactor;
      }
      
      // Corners pulled wide and up
      if (mouthDx > 0.7 && Math.abs(mouthDy) < 0.5) {
        vertex.y += 0.08 * (mouthDx - 0.7) / 0.3;
        vertex.x *= 1 + 0.08 * (mouthDx - 0.7) / 0.3;
      }
    }
    
    // 5. JAW: Stronger, wider
    if (y < -0.5 && y > -0.75) {
      const jawFactor = 1 - Math.abs(y + 0.62) / 0.13;
      if (jawFactor > 0) {
        vertex.x *= 1 + 0.06 * jawFactor * Math.sign(x);
      }
    }
    
    positions.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  
  geometry.attributes.position.needsUpdate = true;
  geometry.computeVertexNormals();
  
  return geometry;
}

// ============================================================================
// MOUTH INTERIOR + TONGUE
// ============================================================================

function createMouthInterior(): THREE.BufferGeometry {
  // Curved interior of open mouth
  const shape = new THREE.Shape();
  shape.moveTo(-0.4, 0);
  shape.quadraticCurveTo(0, -0.15, 0.4, 0);
  shape.quadraticCurveTo(0.35, 0.08, 0, 0.12);
  shape.quadraticCurveTo(-0.35, 0.08, -0.4, 0);
  
  const extrudeSettings = {
    depth: 0.2,
    bevelEnabled: false,
    curveSegments: 16,
  };
  
  const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  geo.rotateX(-0.3);
  geo.translate(0, -0.52, 0.55);
  
  return geo;
}

function createTongue(): THREE.BufferGeometry {
  // Visible tongue inside mouth
  const tongueShape = new THREE.Shape();
  tongueShape.moveTo(-0.18, 0);
  tongueShape.quadraticCurveTo(-0.15, 0.12, 0, 0.15);
  tongueShape.quadraticCurveTo(0.15, 0.12, 0.18, 0);
  tongueShape.quadraticCurveTo(0.12, -0.08, 0, -0.1);
  tongueShape.quadraticCurveTo(-0.12, -0.08, -0.18, 0);
  
  const geo = new THREE.ExtrudeGeometry(tongueShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 3,
    curveSegments: 12,
  });
  
  geo.rotateX(-0.5);
  geo.translate(0, -0.58, 0.48);
  
  return geo;
}

function createLips(): { upper: THREE.BufferGeometry; lower: THREE.BufferGeometry } {
  // Upper lip - wide smile arc
  const upperPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.48, -0.38, 0.72),
    new THREE.Vector3(-0.35, -0.32, 0.82),
    new THREE.Vector3(-0.15, -0.28, 0.88),
    new THREE.Vector3(0, -0.26, 0.90),
    new THREE.Vector3(0.15, -0.28, 0.88),
    new THREE.Vector3(0.35, -0.32, 0.82),
    new THREE.Vector3(0.48, -0.38, 0.72),
  ]);
  const upper = new THREE.TubeGeometry(upperPath, 24, 0.035, 8, false);
  
  // Lower lip
  const lowerPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.42, -0.62, 0.68),
    new THREE.Vector3(-0.25, -0.68, 0.75),
    new THREE.Vector3(0, -0.70, 0.78),
    new THREE.Vector3(0.25, -0.68, 0.75),
    new THREE.Vector3(0.42, -0.62, 0.68),
  ]);
  const lower = new THREE.TubeGeometry(lowerPath, 20, 0.03, 8, false);
  
  return { upper, lower };
}

// ============================================================================
// EYES (Expressive, with lids and pupils)
// ============================================================================

function createEye(isLeft: boolean): THREE.Group {
  const eyeGroup = new THREE.Group();
  const side = isLeft ? -1 : 1;
  
  // Eye socket (indentation in face)
  const socketGeo = new THREE.SphereGeometry(0.18, 24, 16);
  socketGeo.scale(1.1, 1.0, 0.5);
  const socket = new THREE.Mesh(socketGeo);
  socket.position.set(0, 0, -0.05);
  eyeGroup.add(socket);
  
  // Eyeball (oversized for "crazy" look)
  const eyeballGeo = new THREE.SphereGeometry(0.14, 20, 14);
  const eyeball = new THREE.Mesh(eyeballGeo);
  eyeball.position.set(0, 0, 0.02);
  eyeGroup.add(eyeball);
  
  // Iris (ring for wireframe visibility)
  const irisGeo = new THREE.TorusGeometry(0.06, 0.015, 8, 16);
  const iris = new THREE.Mesh(irisGeo);
  iris.position.set(0, -0.01, 0.12);
  eyeGroup.add(iris);
  
  // Pupil (small sphere)
  const pupilGeo = new THREE.SphereGeometry(0.035, 12, 8);
  const pupil = new THREE.Mesh(pupilGeo);
  pupil.position.set(0, -0.01, 0.14);
  eyeGroup.add(pupil);
  
  // Upper eyelid (partial cover for expression)
  const lidShape = new THREE.Shape();
  lidShape.moveTo(-0.16, 0);
  lidShape.quadraticCurveTo(0, 0.08, 0.16, 0);
  lidShape.quadraticCurveTo(0, 0.02, -0.16, 0);
  
  const lidGeo = new THREE.ExtrudeGeometry(lidShape, {
    depth: 0.04,
    bevelEnabled: false,
    curveSegments: 12,
  });
  lidGeo.rotateX(0.2);
  const upperLid = new THREE.Mesh(lidGeo);
  upperLid.position.set(0, 0.1, 0.08);
  upperLid.rotation.x = -0.3;
  eyeGroup.add(upperLid);
  
  // Position the whole eye
  eyeGroup.position.set(side * 0.3, 0.12, 0.68);
  eyeGroup.rotation.y = side * 0.15;
  
  return eyeGroup;
}

function createEyebrow(isLeft: boolean): THREE.BufferGeometry {
  const side = isLeft ? -1 : 1;
  
  // Thick arched eyebrow
  const browPath = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.48, 0.32, 0.72),
    new THREE.Vector3(side * 0.38, 0.42, 0.78),
    new THREE.Vector3(side * 0.28, 0.46, 0.80),
    new THREE.Vector3(side * 0.18, 0.44, 0.78),
    new THREE.Vector3(side * 0.10, 0.38, 0.74),
  ]);
  
  return new THREE.TubeGeometry(browPath, 16, 0.04, 8, false);
}

// ============================================================================
// HAIR (Triangular wedge clumps, not random cones)
// ============================================================================

function createHairClump(length: number, width: number): THREE.BufferGeometry {
  // Triangular wedge shape for each hair clump
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-width / 2, 0);
  shape.lineTo(0, length);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, 0);
  
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width * 0.6,
    bevelEnabled: false,
    curveSegments: 4,
  });
  geo.translate(0, 0, -width * 0.3);
  
  return geo;
}

function createHair(rng: SeededRandom): THREE.Group {
  const hairGroup = new THREE.Group();
  
  // Hair clump positions (intentionally sculpted, not random layout)
  // Framing face on both sides like reference
  const clumpConfigs = [
    // Left side - descending
    { x: -0.85, y: 0.65, z: 0.15, rotZ: 0.8, rotY: -0.3, len: 0.35, wid: 0.12 },
    { x: -0.92, y: 0.45, z: 0.08, rotZ: 0.9, rotY: -0.2, len: 0.4, wid: 0.14 },
    { x: -0.95, y: 0.25, z: 0.0, rotZ: 1.0, rotY: -0.1, len: 0.42, wid: 0.13 },
    { x: -0.92, y: 0.05, z: -0.1, rotZ: 1.1, rotY: 0.0, len: 0.38, wid: 0.12 },
    { x: -0.88, y: -0.12, z: -0.15, rotZ: 1.2, rotY: 0.1, len: 0.35, wid: 0.11 },
    { x: -0.82, y: -0.28, z: -0.2, rotZ: 1.3, rotY: 0.15, len: 0.3, wid: 0.10 },
    
    // Right side - descending (mirrored)
    { x: 0.85, y: 0.65, z: 0.15, rotZ: -0.8, rotY: 0.3, len: 0.35, wid: 0.12 },
    { x: 0.92, y: 0.45, z: 0.08, rotZ: -0.9, rotY: 0.2, len: 0.4, wid: 0.14 },
    { x: 0.95, y: 0.25, z: 0.0, rotZ: -1.0, rotY: 0.1, len: 0.42, wid: 0.13 },
    { x: 0.92, y: 0.05, z: -0.1, rotZ: -1.1, rotY: 0.0, len: 0.38, wid: 0.12 },
    { x: 0.88, y: -0.12, z: -0.15, rotZ: -1.2, rotY: -0.1, len: 0.35, wid: 0.11 },
    { x: 0.82, y: -0.28, z: -0.2, rotZ: -1.3, rotY: -0.15, len: 0.3, wid: 0.10 },
    
    // Top/back hair clumps
    { x: -0.4, y: 0.9, z: -0.3, rotZ: 0.3, rotY: -0.4, len: 0.28, wid: 0.10 },
    { x: 0.0, y: 0.95, z: -0.35, rotZ: 0.0, rotY: 0.0, len: 0.25, wid: 0.09 },
    { x: 0.4, y: 0.9, z: -0.3, rotZ: -0.3, rotY: 0.4, len: 0.28, wid: 0.10 },
    
    // Back of head
    { x: -0.5, y: 0.5, z: -0.7, rotZ: 0.5, rotY: -0.8, len: 0.32, wid: 0.11 },
    { x: 0.0, y: 0.6, z: -0.8, rotZ: 0.0, rotY: Math.PI, len: 0.3, wid: 0.10 },
    { x: 0.5, y: 0.5, z: -0.7, rotZ: -0.5, rotY: 0.8, len: 0.32, wid: 0.11 },
    
    // Bottom chin/neck area (like reference)
    { x: -0.35, y: -0.72, z: 0.3, rotZ: 1.8, rotY: -0.2, len: 0.22, wid: 0.08 },
    { x: -0.15, y: -0.78, z: 0.35, rotZ: 2.0, rotY: -0.1, len: 0.2, wid: 0.07 },
    { x: 0.0, y: -0.80, z: 0.38, rotZ: Math.PI, rotY: 0.0, len: 0.18, wid: 0.06 },
    { x: 0.15, y: -0.78, z: 0.35, rotZ: -2.0, rotY: 0.1, len: 0.2, wid: 0.07 },
    { x: 0.35, y: -0.72, z: 0.3, rotZ: -1.8, rotY: 0.2, len: 0.22, wid: 0.08 },
  ];
  
  for (const cfg of clumpConfigs) {
    // Add slight variation with seeded randomness
    const len = cfg.len * rng.range(0.9, 1.1);
    const wid = cfg.wid * rng.range(0.9, 1.1);
    
    const clumpGeo = createHairClump(len, wid);
    const clump = new THREE.Mesh(clumpGeo);
    
    clump.position.set(
      cfg.x + rng.range(-0.02, 0.02),
      cfg.y + rng.range(-0.02, 0.02),
      cfg.z + rng.range(-0.02, 0.02)
    );
    clump.rotation.set(
      rng.range(-0.1, 0.1),
      cfg.rotY + rng.range(-0.1, 0.1),
      cfg.rotZ + rng.range(-0.05, 0.05)
    );
    
    hairGroup.add(clump);
  }
  
  return hairGroup;
}

// ============================================================================
// BERET (Large, dominant, with visible ribs)
// ============================================================================

function createBeret(): THREE.Group {
  const beretGroup = new THREE.Group();
  
  // Main beret body - soft flattened cap shape
  // Use LatheGeometry for nice even wireframe
  const beretProfile: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const angle = t * Math.PI / 2;
    // Beret cross-section: flat top curving down to rim
    const r = 0.65 * Math.cos(angle * 0.7);
    const y = 0.25 * Math.sin(angle);
    beretProfile.push(new THREE.Vector2(r, y));
  }
  beretProfile.push(new THREE.Vector2(0, 0.25));
  
  const beretGeo = new THREE.LatheGeometry(beretProfile, 32);
  beretGeo.scale(1.0, 0.5, 1.0);
  const beretMesh = new THREE.Mesh(beretGeo);
  beretGroup.add(beretMesh);
  
  // Rim/band (thicker torus at bottom edge)
  const rimGeo = new THREE.TorusGeometry(0.58, 0.05, 8, 32);
  rimGeo.rotateX(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo);
  rim.position.y = -0.02;
  beretGroup.add(rim);
  
  // Small stem/nub on top
  const stemGeo = new THREE.CylinderGeometry(0.025, 0.04, 0.12, 8);
  const stem = new THREE.Mesh(stemGeo);
  stem.position.set(0.05, 0.14, 0);
  beretGroup.add(stem);
  
  // Position and tilt (like reference)
  beretGroup.position.set(0.08, 1.0, -0.05);
  beretGroup.rotation.set(0.15, 0, -0.22);
  
  return beretGroup;
}

// ============================================================================
// MAIN CLASS
// ============================================================================

export class WireframeHead {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  
  private headGroup: THREE.Group;
  private tongueGroup: THREE.Group;
  private eyeGroups: THREE.Group[] = [];
  
  private wireframeMaterial: THREE.LineBasicMaterial;
  private fillMaterial: THREE.MeshBasicMaterial;
  
  private state: HeadState = 'idle';
  private currentCameraPreset: CameraPreset = 'threeQuarterLeft';
  private targetCameraPosition: THREE.Vector3;
  
  private time: number = 0;
  private disposed: boolean = false;
  
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  
  constructor(canvas: HTMLCanvasElement, options: WireframeHeadOptions = {}) {
    const {
      wireframeColor = 0x00FF41,
      fillOpacity = 0.08,
      enableFill = true,
    } = options;
    
    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 1);
    
    // Scene
    this.scene = new THREE.Scene();
    
    // Camera (3/4 view default)
    const aspect = canvas.clientWidth / canvas.clientHeight;
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 100);
    this.targetCameraPosition = CAMERA_PRESETS.threeQuarterLeft.clone();
    this.camera.position.copy(this.targetCameraPosition);
    this.camera.lookAt(0, 0, 0);
    
    // Materials
    this.wireframeMaterial = new THREE.LineBasicMaterial({
      color: wireframeColor,
      transparent: true,
      opacity: 1.0,
    });
    this.materials.push(this.wireframeMaterial);
    
    this.fillMaterial = new THREE.MeshBasicMaterial({
      color: wireframeColor,
      transparent: true,
      opacity: enableFill ? fillOpacity : 0,
      side: THREE.DoubleSide,
    });
    this.materials.push(this.fillMaterial);
    
    // Build head
    this.headGroup = new THREE.Group();
    this.tongueGroup = new THREE.Group();
    this.buildHead(enableFill);
    
    this.scene.add(this.headGroup);
    this.resize();
  }
  
  private addWireframeMesh(geo: THREE.BufferGeometry, parent: THREE.Group, enableFill: boolean): void {
    this.geometries.push(geo);
    
    if (enableFill) {
      const fill = new THREE.Mesh(geo, this.fillMaterial);
      parent.add(fill);
    }
    
    const wireGeo = new THREE.WireframeGeometry(geo);
    this.geometries.push(wireGeo);
    const wire = new THREE.LineSegments(wireGeo, this.wireframeMaterial);
    parent.add(wire);
  }
  
  private buildHead(enableFill: boolean): void {
    const rng = new SeededRandom(54321);
    
    // 1. HEAD BASE
    const headGeo = createHeadGeometry();
    this.addWireframeMesh(headGeo, this.headGroup, enableFill);
    
    // 2. MOUTH INTERIOR
    const mouthGeo = createMouthInterior();
    this.addWireframeMesh(mouthGeo, this.headGroup, enableFill);
    
    // 3. TONGUE
    const tongueGeo = createTongue();
    this.addWireframeMesh(tongueGeo, this.tongueGroup, enableFill);
    this.headGroup.add(this.tongueGroup);
    
    // 4. LIPS
    const lips = createLips();
    this.addWireframeMesh(lips.upper, this.headGroup, enableFill);
    this.addWireframeMesh(lips.lower, this.headGroup, enableFill);
    
    // 5. EYES
    for (const isLeft of [true, false]) {
      const eyeGroup = createEye(isLeft);
      
      for (const child of eyeGroup.children) {
        if (child instanceof THREE.Mesh) {
          const geo = child.geometry;
          this.geometries.push(geo);
          
          if (enableFill) {
            const fill = new THREE.Mesh(geo.clone(), this.fillMaterial);
            fill.position.copy(child.position);
            fill.rotation.copy(child.rotation);
            fill.scale.copy(child.scale);
            eyeGroup.add(fill);
          }
          
          const wireGeo = new THREE.WireframeGeometry(geo);
          this.geometries.push(wireGeo);
          const wire = new THREE.LineSegments(wireGeo, this.wireframeMaterial);
          wire.position.copy(child.position);
          wire.rotation.copy(child.rotation);
          wire.scale.copy(child.scale);
          eyeGroup.add(wire);
        }
      }
      
      this.eyeGroups.push(eyeGroup);
      this.headGroup.add(eyeGroup);
    }
    
    // 6. EYEBROWS
    for (const isLeft of [true, false]) {
      const browGeo = createEyebrow(isLeft);
      this.addWireframeMesh(browGeo, this.headGroup, enableFill);
    }
    
    // 7. HAIR
    const hairGroup = createHair(rng);
    for (const child of hairGroup.children) {
      if (child instanceof THREE.Mesh) {
        const geo = child.geometry;
        this.addWireframeMesh(geo.clone(), this.headGroup, enableFill);
        
        // Copy transform
        const lastWire = this.headGroup.children[this.headGroup.children.length - 1];
        lastWire.position.copy(child.position);
        lastWire.rotation.copy(child.rotation);
        lastWire.scale.copy(child.scale);
        
        if (enableFill) {
          const lastFill = this.headGroup.children[this.headGroup.children.length - 2];
          lastFill.position.copy(child.position);
          lastFill.rotation.copy(child.rotation);
          lastFill.scale.copy(child.scale);
        }
      }
    }
    
    // 8. BERET
    const beretGroup = createBeret();
    for (const child of beretGroup.children) {
      if (child instanceof THREE.Mesh) {
        const geo = child.geometry;
        this.geometries.push(geo);
        
        if (enableFill) {
          const fill = new THREE.Mesh(geo.clone(), this.fillMaterial);
          fill.position.copy(child.position);
          fill.rotation.copy(child.rotation);
          fill.scale.copy(child.scale);
          beretGroup.add(fill);
        }
        
        const wireGeo = new THREE.WireframeGeometry(geo);
        this.geometries.push(wireGeo);
        const wire = new THREE.LineSegments(wireGeo, this.wireframeMaterial);
        wire.position.copy(child.position);
        wire.rotation.copy(child.rotation);
        wire.scale.copy(child.scale);
        beretGroup.add(wire);
      }
    }
    this.headGroup.add(beretGroup);
  }
  
  // ===========================================================================
  // PUBLIC API
  // ===========================================================================
  
  setState(newState: HeadState): void { this.state = newState; }
  getState(): HeadState { return this.state; }
  
  setCameraPreset(preset: CameraPreset): void {
    this.currentCameraPreset = preset;
    this.targetCameraPosition = CAMERA_PRESETS[preset].clone();
  }
  getCameraPreset(): CameraPreset { return this.currentCameraPreset; }
  
  resize(): void {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    
    if (canvas.width !== width || canvas.height !== height) {
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    }
  }
  
  render(dt: number): void {
    if (this.disposed) return;
    
    this.time += dt;
    
    // Smooth camera transition
    this.camera.position.lerp(this.targetCameraPosition, 0.08);
    this.camera.lookAt(0, 0, 0);
    
    // Animations
    switch (this.state) {
      case 'idle':
        this.headGroup.rotation.y += 0.12 * dt;
        this.wireframeMaterial.opacity = 1.0;
        break;
        
      case 'listening':
        this.headGroup.rotation.y += 0.18 * dt;
        this.headGroup.position.y = Math.sin(this.time * 2) * 0.02;
        this.wireframeMaterial.opacity = 0.85 + Math.sin(this.time * 4) * 0.15;
        break;
        
      case 'thinking':
        this.headGroup.rotation.y += 0.06 * dt;
        this.headGroup.rotation.z = Math.sin(this.time * 0.8) * 0.04;
        this.wireframeMaterial.opacity = 0.9 + Math.sin(this.time * 10) * 0.1;
        break;
        
      case 'speaking':
        this.headGroup.rotation.y += 0.1 * dt;
        this.headGroup.rotation.x = Math.sin(this.time * 8) * 0.025;
        // Tongue motion
        this.tongueGroup.position.y = Math.sin(this.time * 12) * 0.015;
        this.tongueGroup.rotation.x = Math.sin(this.time * 10) * 0.08;
        this.wireframeMaterial.opacity = 1.0;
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
