'use client';

import React from 'react';
import Image from 'next/image';
// import dynamic from 'next/dynamic';

// =============================================================================
// 3D HEAD - COMMENTED OUT FOR NOW (keeping for potential future use)
// =============================================================================
// Dynamically import Head3D to avoid SSR issues with Three.js
// const Head3D = dynamic(() => import('@/components/3d/Head3D').then(mod => ({ default: mod.Head3D })), {
//   ssr: false,
//   loading: () => (
//     <div style={{ 
//       width: '100%', 
//       height: '100%', 
//       display: 'flex', 
//       alignItems: 'center', 
//       justifyContent: 'center',
//       minHeight: '420px',
//     }}>
//       {/* Fallback loading state */}
//       <div style={{
//         width: '200px',
//         height: '200px',
//         borderRadius: '50%',
//         border: '2px solid rgba(0,255,65,0.5)',
//         animation: 'pulse 1.5s ease-in-out infinite',
//       }} />
//       <style>{`
//         @keyframes pulse {
//           0%, 100% { transform: scale(1); opacity: 0.5; }
//           50% { transform: scale(1.05); opacity: 1; }
//         }
//       `}</style>
//     </div>
//   ),
// });
// =============================================================================

export const LandingHero: React.FC = () => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem', textAlign: 'center', width: '100%' }}>
      {/* Original Prophet Avatar */}
      <div style={{ 
        width: '100%', 
        maxWidth: '420px', 
        height: '420px',
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <Image
          src="/head-wireframe.png"
          alt="Prophet AI"
          width={380}
          height={380}
          style={{
            objectFit: 'contain',
            filter: 'brightness(1.1) drop-shadow(0 0 30px rgba(0,255,65,0.5))',
            animation: 'float 6s ease-in-out infinite, headPulse 3s ease-in-out infinite',
          }}
          priority
        />
      </div>
      
      {/* =================================================================
          3D HEAD - COMMENTED OUT FOR NOW (keeping for potential future use)
          =================================================================
      <div style={{ 
        width: '100%', 
        maxWidth: '420px', 
        height: '420px',
        position: 'relative',
      }}>
        <Head3D size="large" interactive={true} />
      </div>
          ================================================================= */}
      
      <div
        style={{
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
          fontSize: '1.5rem',
          fontWeight: 700,
          color: '#00ff41',
          letterSpacing: '0.025em',
        }}
      >
        &gt; ps
      </div>
    </div>
  );
};

