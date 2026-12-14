import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props { children: ReactNode; resetKey: string }

/** Keeps an error on one page from blanking the whole site: the header, nav
 *  and footer stay up and the page shows what went wrong. The error clears
 *  when resetKey (the route) changes, without remounting the page otherwise. */
export default class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CALM page error:', error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-sm sm:px-6">
        <h1 className="text-lg font-semibold">Something went wrong on this page</h1>
        <p className="mt-2 text-neutral-600">
          Nothing you entered left this browser. Reload the page, or pick
          another page above.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-md border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-700">
          {error.message}
        </pre>
        <button onClick={() => window.location.reload()}
          className="mt-4 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white">
          Reload
        </button>
      </div>
    );
  }
}
