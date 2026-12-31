import React, { useEffect, useRef } from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, className = '', ...props }, ref) => {
    const baseStyles = `
      w-full px-4 py-2 rounded-lg
      bg-bg-secondary border border-border
      text-text-primary placeholder-text-secondary
      transition-all duration-200
      focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20
      disabled:opacity-50 disabled:cursor-not-allowed
    `;

    const errorStyles = error
      ? 'border-error focus:border-error focus:ring-error/20'
      : '';

    const inputClasses = `
      ${baseStyles}
      ${errorStyles}
      ${className}
    `.replace(/\s+/g, ' ').trim();

    return (
      <div className="w-full">
        {label && (
          <label className="block text-sm font-medium text-text-primary mb-2">
            {label}
          </label>
        )}
        <input ref={ref} className={inputClasses} {...props} />
        {hint && !error && (
          <p className="mt-1 text-xs text-text-secondary">{hint}</p>
        )}
        {error && (
          <p className="mt-1 text-xs text-error">{error}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';

// Textarea with auto-resize
export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
  hint?: string;
  autoResize?: boolean;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, error, hint, autoResize = false, className = '', onChange, ...props }, ref) => {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);

    const adjustHeight = () => {
      const textarea = textareaRef.current;
      if (textarea && autoResize) {
        textarea.style.height = 'auto';
        textarea.style.height = `${textarea.scrollHeight}px`;
      }
    };

    useEffect(() => {
      adjustHeight();
    }, [props.value]);

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      adjustHeight();
      onChange?.(e);
    };

    const baseStyles = `
      w-full px-4 py-2 rounded-lg
      bg-bg-secondary border border-border
      text-text-primary placeholder-text-secondary
      transition-all duration-200
      focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20
      disabled:opacity-50 disabled:cursor-not-allowed
      resize-none
    `;

    const errorStyles = error
      ? 'border-error focus:border-error focus:ring-error/20'
      : '';

    const textareaClasses = `
      ${baseStyles}
      ${errorStyles}
      ${className}
    `.replace(/\s+/g, ' ').trim();

    return (
      <div className="w-full">
        {label && (
          <label className="block text-sm font-medium text-text-primary mb-2">
            {label}
          </label>
        )}
        <textarea
          ref={(node) => {
            textareaRef.current = node;
            if (typeof ref === 'function') {
              ref(node);
            } else if (ref) {
              ref.current = node;
            }
          }}
          className={textareaClasses}
          onChange={handleChange}
          {...props}
        />
        {hint && !error && (
          <p className="mt-1 text-xs text-text-secondary">{hint}</p>
        )}
        {error && (
          <p className="mt-1 text-xs text-error">{error}</p>
        )}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';

// Select
export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  hint?: string;
  options: { value: string; label: string }[];
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, hint, options, className = '', ...props }, ref) => {
    const baseStyles = `
      w-full px-4 py-2 rounded-lg
      bg-bg-secondary border border-border
      text-text-primary
      transition-all duration-200
      focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20
      disabled:opacity-50 disabled:cursor-not-allowed
      cursor-pointer
    `;

    const errorStyles = error
      ? 'border-error focus:border-error focus:ring-error/20'
      : '';

    const selectClasses = `
      ${baseStyles}
      ${errorStyles}
      ${className}
    `.replace(/\s+/g, ' ').trim();

    return (
      <div className="w-full">
        {label && (
          <label className="block text-sm font-medium text-text-primary mb-2">
            {label}
          </label>
        )}
        <select ref={ref} className={selectClasses} {...props}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {hint && !error && (
          <p className="mt-1 text-xs text-text-secondary">{hint}</p>
        )}
        {error && (
          <p className="mt-1 text-xs text-error">{error}</p>
        )}
      </div>
    );
  }
);

Select.displayName = 'Select';

