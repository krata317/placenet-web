import { Link } from 'react-router-dom';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const NotFoundPage = () => (
  <div className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col items-center justify-center gap-6 px-4 text-center">
    <p className="font-display text-[64px] italic leading-none text-muted-foreground/40">404</p>
    <div className="space-y-2">
      <h1 className="text-[22px] font-semibold tracking-[-0.02em]">This page has moved on</h1>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        The link may be out of date, or the page no longer exists.
      </p>
    </div>
    <Link to="/" className={cn(buttonVariants({ variant: 'outline' }))}>
      Back to home
    </Link>
  </div>
);
