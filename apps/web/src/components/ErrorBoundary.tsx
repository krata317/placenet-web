import { Component, type ErrorInfo, type ReactNode } from 'react';
import { LogoMark } from '@/components/brand';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Last line of defence against a blank screen.
 *
 * React unmounts the whole tree when a component throws during render, which is
 * what a single wrong field name used to do here. Catching it keeps the rest of
 * the application usable and tells the person what happened instead of showing
 * an empty white page.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Kept in the browser console so the detail is available without a server log.
    console.error('Unhandled render error', error, info.componentStack);
  }

  override render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-8 text-center shadow-soft">
          <LogoMark className="mx-auto block h-11 w-11" />
          <h1 className="mt-5 text-[18px] font-semibold tracking-[-0.02em] text-foreground">Something went wrong</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            Reload the page to try again. If it keeps happening, let your placement team know.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Reload
            </button>
            <a
              href="/"
              className="inline-flex h-10 items-center justify-center rounded-lg border border-input bg-card px-4 text-sm font-medium text-foreground shadow-xs transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Go home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
