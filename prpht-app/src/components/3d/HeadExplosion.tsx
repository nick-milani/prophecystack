'use client';

import { Canvas, useFrame } from '@react-three/fiber';
import { useRef, useMemo, useState, useEffect } from 'react';
import * as THREE from 'three';
import { HEAD_COLORS } from './WireframeShader';

interface Particle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  rotation: THREE.Euler;
  rotationSpeed: THREE.Vector3;
  scale: number;
  opacity: number;
}

interface HeadExplosionProps {
  onComplete: () => void;
  duration?: number;
}

export function HeadExplosion({ onComplete, duration = 1500 }: HeadExplosionProps) {
  const [isComplete, setIsComplete] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsComplete(true);
      onComplete();
    }, duration);
    return () => clearTimeout(timer);
  }, [duration, onComplete]);

  if (isComplete) return null;

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        position: 'absolute',
        top: 0,
        left: 0,
        pointerEvents: 'none',
      }}
    >
      <Canvas
        camera={{ position: [0, 0, 4], fov: 50 }}
        style={{
          width: '100%',
          height: '100%',
          background: 'transparent',
        }}
        gl={{ alpha: true, antialias: true }}
      >
        <ambientLight intensity={0.3} />
        <pointLight position={[0, 0, 5]} intensity={1} color={HEAD_COLORS.primary} />
        <ExplosionParticles duration={duration} />
      </Canvas>
    </div>
  );
}

function ExplosionParticles({ duration }: { duration: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const startTimeRef = useRef(performance.now());
  
  // Generate particles
  const particles = useMemo<Particle[]>(() => {
    const count = 30;
    const particles: Particle[] = [];
    
    for (let i = 0; i < count; i++) {
      // Random direction outward
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 2 + Math.random() * 4;
      
      particles.push({
        position: new THREE.Vector3(
          (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.5
        ),
        velocity: new THREE.Vector3(
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.sin(phi) * Math.sin(theta) * speed,
          Math.cos(phi) * speed
        ),
        rotation: new THREE.Euler(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2
        ),
        rotationSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 10
        ),
        scale: 0.1 + Math.random() * 0.15,
        opacity: 1,
      });
    }
    
    return particles;
  }, []);

  // Particle geometries
  const geometries = useMemo(() => [
    new THREE.TetrahedronGeometry(1, 0),
    new THREE.OctahedronGeometry(1, 0),
    new THREE.BoxGeometry(1, 1, 1),
  ], []);

  useFrame((_, delta) => {
    const elapsed = performance.now() - startTimeRef.current;
    const progress = Math.min(1, elapsed / duration);
    
    // Update each particle
    particles.forEach((particle, i) => {
      // Apply gravity
      particle.velocity.y -= delta * 3;
      
      // Update position
      particle.position.add(particle.velocity.clone().multiplyScalar(delta));
      
      // Update rotation
      particle.rotation.x += particle.rotationSpeed.x * delta;
      particle.rotation.y += particle.rotationSpeed.y * delta;
      particle.rotation.z += particle.rotationSpeed.z * delta;
      
      // Fade out
      particle.opacity = Math.max(0, 1 - progress * 1.5);
    });
  });

  return (
    <group ref={groupRef}>
      {particles.map((particle, i) => (
        <mesh
          key={i}
          position={particle.position}
          rotation={particle.rotation}
          scale={particle.scale}
        >
          <primitive object={geometries[i % geometries.length].clone()} attach="geometry" />
          <meshBasicMaterial
            color={HEAD_COLORS.primary}
            wireframe
            transparent
            opacity={particle.opacity}
          />
        </mesh>
      ))}
    </group>
  );
}

export default HeadExplosion;
