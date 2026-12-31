import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'icon';
export type ButtonSize = 'small' | 'default' | 'large';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  children: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'default',
      isLoading = false,
      disabled = false,
      className = '',
      children,
      ...props
    },
    ref
  ) => {
    const baseStyles = `
      inline-flex items-center justify-center
      font-medium transition-all duration-200
      cursor-pointer disabled:cursor-not-allowed disabled:opacity-50
      focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-bg-dark
      rounded-lg
    `;

    const variantStyles = {
      primary: `
        bg-accent text-bg-dark
        hover:bg-accent-hover
        focus:ring-accent
        disabled:hover:bg-accent
      `,
      secondary: `
        bg-green text-bg-dark
        hover:bg-green-bright
        focus:ring-green
        disabled:hover:bg-green
      `,
      ghost: `
        bg-transparent text-text-primary border-2 border-border
        hover:border-accent hover:text-accent
        focus:ring-accent
        disabled:hover:border-border disabled:hover:text-text-primary
      `,
      danger: `
        bg-error text-text-primary
        hover:brightness-110
        focus:ring-error
        disabled:hover:brightness-100
      `,
      icon: `
        bg-transparent text-text-secondary
        hover:text-accent hover:bg-bg-secondary
        focus:ring-accent
        p-2
      `,
    };

    const sizeStyles = {
      small: variant === 'icon' ? 'w-8 h-8' : 'px-3 py-1.5 text-sm',
      default: variant === 'icon' ? 'w-10 h-10' : 'px-4 py-2 text-base',
      large: variant === 'icon' ? 'w-12 h-12' : 'px-6 py-3 text-lg',
    };

    const classes = `
      ${baseStyles}
      ${variantStyles[variant]}
      ${sizeStyles[size]}
      ${className}
    `.replace(/\s+/g, ' ').trim();

    return (
      <button
        ref={ref}
        className={classes}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading ? (
          <>
            <svg
              className="animate-spin -ml-1 mr-2 h-4 w-4"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            {children}
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';

