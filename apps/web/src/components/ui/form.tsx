import { createContext, forwardRef, useContext, useId, useState } from 'react';
import type { InputHTMLAttributes, LabelHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { ChevronDown, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils';

const fieldBase = [
  'w-full rounded-lg border border-input bg-card px-3.5 text-sm text-foreground shadow-xs',
  'transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground',
  'hover:border-muted-foreground/30',
  'focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/20',
  'disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
];

interface FieldA11y {
  errorId?: string;
  hintId?: string;
  invalid: boolean;
  required: boolean;
}

const FieldContext = createContext<FieldA11y | null>(null);

interface AriaProps {
  'aria-describedby'?: string;
  /** Mirrors React's own union so any intrinsic element satisfies it. */
  'aria-invalid'?: boolean | 'false' | 'grammar' | 'spelling' | 'true';
  'aria-required'?: boolean | 'false' | 'true';
}

/**
 * Connects a control to the message that describes it. `Field` publishes the
 * ids; every control reads them, so no call site has to remember aria wiring.
 */
function useFieldA11y<T extends AriaProps>(props: T): T {
  const context = useContext(FieldContext);
  if (!context) return props;

  const describedBy =
    [props['aria-describedby'], context.errorId ?? context.hintId].filter(Boolean).join(' ') || undefined;

  return {
    ...props,
    'aria-invalid': context.invalid || undefined,
    'aria-describedby': describedBy,
    'aria-required': context.required || undefined,
  } as T;
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(fieldBase, 'h-10', className)} {...useFieldA11y(props)} />
));
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(fieldBase, 'min-h-[92px] resize-y py-2.5 leading-relaxed', className)}
      {...useFieldA11y(props)}
    />
  ),
);
Textarea.displayName = 'Textarea';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <div className={cn('relative', className)}>
      <select ref={ref} className={cn(fieldBase, 'h-10 cursor-pointer appearance-none pr-9')} {...useFieldA11y(props)}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
    </div>
  ),
);
Select.displayName = 'Select';

export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => {
    const [visible, setVisible] = useState(false);
    return (
      <div className="relative">
        <input
          ref={ref}
          type={visible ? 'text' : 'password'}
          className={cn(fieldBase, 'h-10 pr-10', className)}
          {...useFieldA11y(props)}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    );
  },
);
PasswordInput.displayName = 'PasswordInput';

export const Label = ({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) => (
  <label className={cn('text-[13px] font-medium leading-none text-foreground', className)} {...props} />
);

export const Field = ({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) => {
  const generatedId = useId();
  const base = htmlFor ?? generatedId;
  const errorId = error ? `${base}-error` : undefined;
  const hintId = hint && !error ? `${base}-hint` : undefined;

  return (
    <FieldContext.Provider value={{ errorId, hintId, invalid: Boolean(error), required: Boolean(required) }}>
      <div className={cn('flex flex-col gap-2', className)}>
        <Label htmlFor={htmlFor}>
          {label}
          {required ? (
            <span className="ml-0.5 text-destructive" aria-hidden>
              *
            </span>
          ) : null}
        </Label>
        {children}
        {hint && !error ? (
          <p id={hintId} className="text-xs leading-relaxed text-muted-foreground">
            {hint}
          </p>
        ) : null}
        {error ? (
          <p id={errorId} role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
};

export const Checkbox = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      type="checkbox"
      className={cn(
        'h-4 w-4 shrink-0 cursor-pointer rounded-[5px] border-input accent-primary',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className,
      )}
      {...props}
    />
  ),
);
Checkbox.displayName = 'Checkbox';
