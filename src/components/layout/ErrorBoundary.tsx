import { AlertTriangle } from 'lucide-react';
import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react';
import styles from './ErrorBoundary.module.css';

export interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  resetCount: number;
}

/**
 * Top-level React error boundary providing a clean recovery action back to the Starting Page.
 * Intentionally avoids exposing raw error messages or stack traces to end users.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    resetCount: 0,
  };

  static getDerivedStateFromError(): Partial<ErrorBoundaryState> {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error caught by ErrorBoundary:', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState((prev) => ({
      hasError: false,
      resetCount: prev.resetCount + 1,
    }));
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className={styles.container}>
          <section role="alert" className={styles.card} aria-labelledby="error-boundary-heading">
            <span className={styles.iconWrap} aria-hidden="true">
              <AlertTriangle size={24} strokeWidth={2} aria-hidden="true" />
            </span>
            <h1 id="error-boundary-heading" className={styles.heading}>
              Something went wrong
            </h1>
            <p className={styles.message}>
              An unexpected error interrupted this screen. You can return to the starting page to
              begin again.
            </p>
            <button type="button" className={styles.button} onClick={this.handleReset}>
              Return to Starting Page
            </button>
          </section>
        </main>
      );
    }

    return <Fragment key={this.state.resetCount}>{this.props.children}</Fragment>;
  }
}
