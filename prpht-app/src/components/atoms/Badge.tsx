import React from 'react';

export type BadgeVariant = 'success' | 'error' | 'warning' | 'pending' | 'info';
export type BadgeStyle = 'solid' | 'outline';

export interface BadgeProps {
  variant?: BadgeVariant;
  style?: BadgeStyle;
  children: React.ReactNode;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = 'info',
  style = 'solid',
  children,
  className = '',
}) => {
  const baseStyles = `
    inline-flex items-center gap-1.5
    px-2.5 py-1 rounded-full
    text-xs font-medium
    transition-colors duration-200
  `;

  const variantStyles = {
    success: {
      solid: 'bg-success/20 text-success border border-success/30',
      outline: 'bg-transparent text-success border border-success',
    },
    error: {
      solid: 'bg-error/20 text-error border border-error/30',
      outline: 'bg-transparent text-error border border-error',
    },
    warning: {
      solid: 'bg-warning/20 text-warning border border-warning/30',
      outline: 'bg-transparent text-warning border border-warning',
    },
    pending: {
      solid: 'bg-text-secondary/20 text-text-secondary border border-text-secondary/30',
      outline: 'bg-transparent text-text-secondary border border-text-secondary',
    },
    info: {
      solid: 'bg-green/20 text-green border border-green/30',
      outline: 'bg-transparent text-green border border-green',
    },
  };

  const classes = `
    ${baseStyles}
    ${variantStyles[variant][style]}
    ${className}
  `.replace(/\s+/g, ' ').trim();

  return <span className={classes}>{children}</span>;
};

// Environment Badge with colored left accent bar
export interface EnvironmentBadgeProps {
  environment: string;
  status?: 'connected' | 'expired' | 'not-configured' | 'deploying';
  className?: string;
}

export const EnvironmentBadge: React.FC<EnvironmentBadgeProps> = ({
  environment,
  status = 'not-configured',
  className = '',
}) => {
  const statusColors = {
    connected: 'before:bg-success',
    expired: 'before:bg-warning',
    'not-configured': 'before:bg-text-secondary',
    deploying: 'before:bg-green',
  };

  const classes = `
    relative inline-flex items-center
    px-3 py-1.5 rounded-lg
    bg-bg-secondary border border-border
    text-xs font-medium text-text-primary
    before:absolute before:left-0 before:top-0 before:bottom-0
    before:w-1 before:rounded-l-lg
    transition-all duration-200
    hover:border-accent/30
    ${statusColors[status]}
    ${className}
  `.replace(/\s+/g, ' ').trim();

  return (
    <span className={classes} data-status={status}>
      {environment}
    </span>
  );
};

// Status dot for integrations
export interface StatusDotProps {
  status: 'success' | 'error' | 'warning' | 'pending';
  className?: string;
}

export const StatusDot: React.FC<StatusDotProps> = ({ status, className = '' }) => {
  const statusColors = {
    success: 'bg-success',
    error: 'bg-error',
    warning: 'bg-warning',
    pending: 'bg-text-secondary',
  };

  const classes = `
    inline-block w-2 h-2 rounded-full
    ${statusColors[status]}
    ${className}
  `.replace(/\s+/g, ' ').trim();

  return <span className={classes} />;
};

