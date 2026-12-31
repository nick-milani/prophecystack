import React from 'react';

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  labelPosition?: 'left' | 'right';
  disabled?: boolean;
  className?: string;
}

export const Toggle: React.FC<ToggleProps> = ({
  checked,
  onChange,
  label,
  labelPosition = 'right',
  disabled = false,
  className = '',
}) => {
  const handleClick = () => {
    if (!disabled) {
      onChange(!checked);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      handleClick();
    }
  };

  const toggleSwitch = (
    <div
      className={`
        relative inline-flex h-6 w-11 items-center rounded-full
        transition-colors duration-200 ease-in-out
        ${checked ? 'bg-accent' : 'bg-border'}
        ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
      `.replace(/\s+/g, ' ').trim()}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      role="switch"
      aria-checked={checked}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
    >
      <span
        className={`
          inline-block h-4 w-4 transform rounded-full
          bg-white transition-transform duration-200 ease-in-out
          ${checked ? 'translate-x-6' : 'translate-x-1'}
        `.replace(/\s+/g, ' ').trim()}
      />
    </div>
  );

  if (!label) {
    return <div className={className}>{toggleSwitch}</div>;
  }

  return (
    <label
      className={`
        inline-flex items-center gap-3
        ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}
        ${className}
      `.replace(/\s+/g, ' ').trim()}
    >
      {labelPosition === 'left' && (
        <span className="text-sm font-medium text-text-primary select-none">
          {label}
        </span>
      )}
      {toggleSwitch}
      {labelPosition === 'right' && (
        <span className="text-sm font-medium text-text-primary select-none">
          {label}
        </span>
      )}
    </label>
  );
};

// Checkbox variant (for forms)
export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
  className = '',
}) => {
  const handleClick = () => {
    if (!disabled) {
      onChange(!checked);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      handleClick();
    }
  };

  return (
    <label
      className={`
        inline-flex items-center gap-2
        ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}
        ${className}
      `.replace(/\s+/g, ' ').trim()}
    >
      <div
        className={`
          w-5 h-5 rounded border-2 flex items-center justify-center
          transition-all duration-200
          ${
            checked
              ? 'bg-accent border-accent'
              : 'bg-transparent border-border'
          }
          ${!disabled && 'hover:border-accent'}
        `.replace(/\s+/g, ' ').trim()}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        role="checkbox"
        aria-checked={checked}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
      >
        {checked && (
          <svg
            className="w-3 h-3 text-bg-dark"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="3"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path d="M5 13l4 4L19 7" />
          </svg>
        )}
      </div>
      {label && (
        <span className="text-sm text-text-primary select-none">{label}</span>
      )}
    </label>
  );
};

