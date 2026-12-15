import React from 'react';
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(e: Error) { console.error(e); }
  render() {
    if (!this.state.error) return this.props.children;
    return <div className="min-h-full grid place-items-center p-6 text-center"><div className="max-w-sm"><p className="text-4xl">🫖</p><h1 className="text-xl font-semibold mt-2">Something spilled.</h1><p className="text-muted text-sm mt-1">Your data is saved on this device. Reloading usually fixes it.</p><pre className="text-left text-xs bg-surface2 rounded-xl p-3 mt-3 overflow-auto max-h-40">{this.state.error.message}</pre><button className="mt-4 min-h-12 px-5 rounded-2xl bg-accent text-accentInk font-bold" onClick={() => location.reload()}>Reload</button></div></div>;
  }
}
