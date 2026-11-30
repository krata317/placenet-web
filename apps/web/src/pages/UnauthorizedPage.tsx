import { Link } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const UnauthorizedPage = () => (
  <div className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center gap-6 px-4 text-center">
    <p className="font-display text-[64px] italic leading-none text-muted-foreground/40">Private</p>
    <div className="space-y-2">
      <h1 className="text-[22px] font-semibold tracking-[-0.02em]">This area belongs to another account</h1>
      <p className="max-w-sm text-[13px] leading-relaxed text-muted-foreground">
        Students, recruiters and institutes each have their own workspace. Sign in with the account you meant to use.
      </p>
    </div>
    <div className="flex gap-2">
      <Link to="/login" className={cn(buttonVariants())}>
        Sign in again
      </Link>
      <Link to="/" className={cn(buttonVariants({ variant: 'outline' }))}>
        Back to home
      </Link>
    </div>
  </div>
);
