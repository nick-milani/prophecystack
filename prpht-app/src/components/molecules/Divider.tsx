import React from 'react';

export const Divider: React.FC = () => {
  return (
    <div style={{ display: 'flex', alignItems: 'center', fontSize: '0.875rem', color: '#9a9ab5' }}>
      <div style={{ flex: 1, borderTop: '1px solid rgba(148, 163, 184, 0.4)' }} />
      <span style={{ padding: '0 0.75rem' }}>or</span>
      <div style={{ flex: 1, borderTop: '1px solid rgba(148, 163, 184, 0.4)' }} />
    </div>
  );
};

