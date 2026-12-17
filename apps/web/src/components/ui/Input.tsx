import React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-');
    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-medium uppercase tracking-wider text-[#9AA3B2]"
          >
            {label}
          </label>
        )}
        <input
          id={inputId}
          ref={ref}
          className={cn(
            'w-full h-10 px-3.5 rounded-lg bg-[#111318] border border-white/10 text-sm text-[#F5F6FA] placeholder:text-[#9AA3B2]/50 focus:outline-none focus:border-[#6478F6] focus:ring-1 focus:ring-[#6478F6] transition-colors',
            error && 'border-[#E65B68] focus:border-[#E65B68] focus:ring-[#E65B68]',
            className
          )}
          {...props}
        />
        {error && <p className="text-xs text-[#E65B68]">{error}</p>}
      </div>
    );
  }
);
Input.displayName = 'Input';
