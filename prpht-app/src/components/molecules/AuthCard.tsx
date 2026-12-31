import React from 'react';

interface AuthCardProps {
  children: React.ReactNode;
  className?: string;
}

export const AuthCard: React.FC<AuthCardProps> = ({ children, className = '' }) => {
  return (
    <div
      className={`${className}`}
      style={{
        width: '100%',
        maxWidth: '420px',
        background: 'rgba(31, 41, 55, 0.95)',
        border: '1px solid #00ff41',
        borderRadius: '16px',
        padding: '24px',
        boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
      }}
    >
      {children}
    </div>
  );
};

