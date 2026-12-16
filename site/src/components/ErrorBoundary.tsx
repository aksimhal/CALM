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
      <div className="mx-auto max-w-3xl px-5 py-16 text-[15px]">
        <h1 className="font-serif text-[28px] font-medium">Something went wrong on this page</h1>
        <p className="mt-2 text-muted">
          Nothing you entered left this browser. Reload the page, or pick
          another page above.
        </p>
        <pre className="mt-4 overflow-x-auto bg-band p-3 text-[12.5px] text-ink/85">
          {error.message}
        </pre>
        <button onClick={() => window.location.reload()}
          className="mt-4 rounded-[3px] bg-accent px-4 py-1.5 text-[14px] font-bold text-white">
          Reload
        </button>
      </div>
    );
  }
}
