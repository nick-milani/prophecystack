import React from 'react';

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
}

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  hover = false,
  onClick,
}) => {
  const baseStyles = `
    bg-bg-secondary border border-border
    rounded-xl p-6
    transition-all duration-200
  `;

  const hoverStyles = hover
    ? `
      hover:transform hover:-translate-y-1
      hover:shadow-lg hover:shadow-accent/10
      hover:border-accent/30
      cursor-pointer
    `
    : '';

  const classes = `
    ${baseStyles}
    ${hoverStyles}
    ${className}
  `.replace(/\s+/g, ' ').trim();

  return (
    <div className={classes} onClick={onClick}>
      {children}
    </div>
  );
};

// Card with header/body/footer slots
export interface CardHeaderProps {
  children: React.ReactNode;
  className?: string;
}

export const CardHeader: React.FC<CardHeaderProps> = ({ children, className = '' }) => {
  return (
    <div className={`flex items-center justify-between mb-4 ${className}`}>
      {children}
    </div>
  );
};

export interface CardBodyProps {
  children: React.ReactNode;
  className?: string;
}

export const CardBody: React.FC<CardBodyProps> = ({ children, className = '' }) => {
  return <div className={className}>{children}</div>;
};

export interface CardFooterProps {
  children: React.ReactNode;
  className?: string;
}

export const CardFooter: React.FC<CardFooterProps> = ({ children, className = '' }) => {
  return (
    <div className={`flex items-center gap-2 mt-4 pt-4 border-t border-border ${className}`}>
      {children}
    </div>
  );
};

// Metric Card (for dashboard)
export interface MetricCardProps {
  title: string;
  value: string | number;
  change?: {
    value: number;
    label: string;
  };
  icon?: React.ReactNode;
  className?: string;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  title,
  value,
  change,
  icon,
  className = '',
}) => {
  const isPositive = change && change.value > 0;
  const isNegative = change && change.value < 0;

  return (
    <Card hover className={className}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-text-secondary text-sm font-medium mb-1">{title}</p>
          <p className="text-3xl font-bold text-text-primary">{value}</p>
          {change && (
            <p className="text-sm mt-2">
              <span
                className={`font-medium ${
                  isPositive ? 'text-success' : isNegative ? 'text-error' : 'text-text-secondary'
                }`}
              >
                {isPositive ? '+' : ''}
                {change.value}%
              </span>
              <span className="text-text-secondary ml-1">{change.label}</span>
            </p>
          )}
        </div>
        {icon && (
          <div className="text-accent text-2xl opacity-80">
            {icon}
          </div>
        )}
      </div>
    </Card>
  );
};

