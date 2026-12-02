import { Component, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

/** Catches render errors so one broken view never blanks the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey?: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  componentDidCatch(error: Error) { console.error('[Eventopia] view crashed:', error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-danger/10 text-danger"><AlertTriangle className="h-7 w-7" /></span>
        <h1 className="font-display text-2xl font-semibold">This view hit a snag</h1>
        <p className="text-sm text-muted">Something unexpected happened while rendering. Try again, or reload the page if it keeps happening.</p>
        <p className="max-w-full truncate rounded-lg bg-surface2 px-3 py-1.5 font-mono text-xs text-muted">{this.state.error.message}</p>
        <div className="mt-2 flex gap-2">
          <button onClick={() => this.setState({ error: null })} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-brand-ink"><RotateCcw className="h-4 w-4" />Try again</button>
          <a href="/" className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold"><Home className="h-4 w-4" />Home</a>
        </div>
      </div>
    );
  }
}
