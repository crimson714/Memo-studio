import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#f8edf0] dark:bg-[#181519] text-[#201a1d] dark:text-[#f5eaf0] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#fffaf9] dark:bg-[#282229] border border-[#eadde1] dark:border-[#42353e] rounded-2xl p-7 text-center space-y-4 shadow-lg">
            <div className="text-3xl text-[#d58ba5]">✳</div>
            <h1 className="text-xl font-bold tracking-tight">
              Something interrupted your studio
            </h1>
            <p className="text-xs text-[#8c7c83] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-lg bg-[#292329] dark:bg-[#f1dce3] text-white dark:text-[#292329] text-xs font-semibold cursor-pointer"
            >
              Reload Memo Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
