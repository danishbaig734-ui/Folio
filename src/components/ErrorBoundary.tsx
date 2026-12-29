import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Application Error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = 'Something went wrong while communicating with your library.';
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string };
        if (parsed.error?.includes('Quota exceeded')) {
          friendlyMessage =
            'Daily database quota has been reached. Quota resets daily at midnight Pacific.';
        } else if (parsed.error?.includes('permission') || parsed.error?.includes('PERMISSION_DENIED')) {
          friendlyMessage =
            'You do not have permission to access this data. Please sign in again and retry.';
        }
      } catch {
        // Keep friendly fallback message.
      }

      return (
        <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--md-surface)] px-6 py-12 text-[var(--md-on-surface)]">
          <div className="w-full max-w-md rounded-[28px] bg-[var(--md-surface-container-low)] p-8 text-center">
            <h1 className="text-[22px] font-semibold leading-snug text-[var(--md-on-surface)]">
              Unable to load Folio
            </h1>
            <p className="mt-2 text-[14px] leading-relaxed text-[var(--md-on-surface-variant)]">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex min-h-[48px] cursor-pointer items-center justify-center rounded-full bg-[var(--md-primary)] px-6 text-[14px] font-semibold text-[var(--md-on-primary)] transition-transform active:scale-[0.97]"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
