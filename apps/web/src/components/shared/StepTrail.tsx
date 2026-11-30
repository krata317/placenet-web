import { cn } from '@/lib/utils';

/** A quiet progress trail for the multi-step registration flows. */
export const StepTrail = ({ steps, current }: { steps: string[]; current: number }) => (
  <div className="mb-6 space-y-2">
    <div className="flex gap-1.5">
      {steps.map((step, index) => (
        <span
          key={step}
          className={cn(
            'h-1 flex-1 rounded-full transition-colors duration-300',
            index <= current ? 'bg-primary' : 'bg-border',
          )}
        />
      ))}
    </div>
    <p className="text-[11px] font-medium text-muted-foreground">
      Step {current + 1} of {steps.length} · {steps[current]}
    </p>
  </div>
);
