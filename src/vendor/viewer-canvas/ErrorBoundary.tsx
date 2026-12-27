import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertOctagon, RotateCcw, ChevronDown, ChevronUp, Copy, Check } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
  reloadLabel?: string;
  onReset?: () => void;
  onUndoAndReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
  copied: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    error: null,
    errorInfo: null,
    showDetails: false,
    copied: false,
  };

  public static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReset = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      showDetails: false,
      copied: false,
    });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  private handleUndoAndReset = () => {
    if (this.props.onUndoAndReset) {
      this.props.onUndoAndReset();
    }
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      showDetails: false,
      copied: false,
    });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  private handleReload = () => {
    window.location.reload();
  };

  private handleCopyDiagnostic = () => {
    const { error, errorInfo } = this.state;
    const diagnostic = [
      `Ontology Viewer Error Diagnostic`,
      `Timestamp: ${new Date().toISOString()}`,
      `Error: ${error?.name || 'Error'}: ${error?.message || 'Unknown error'}`,
      `Stack:\n${error?.stack || 'No stack trace available'}`,
      `Component Stack:\n${errorInfo?.componentStack || 'No component stack available'}`,
    ].join('\n\n');

    navigator.clipboard.writeText(diagnostic);
    this.setState({ copied: true });
    setTimeout(() => this.setState({ copied: false }), 2000);
  };

  public render() {
    if (this.state.hasError) {
      const { error, errorInfo, showDetails, copied } = this.state;
      const title = this.props.fallbackTitle || 'A render error occurred';
      const message =
        this.props.fallbackMessage ||
        'An unexpected runtime issue interrupted the view. You can safely reset the panel or reload the workspace.';

      return (
        <div className="w-full h-full min-h-[320px] flex items-center justify-center p-6 bg-canvas select-none">
          <div className="w-full max-w-xl bg-surface-1 border border-subtle rounded-none p-5 flex flex-col gap-3 text-left">
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-[2px] bg-status-avoid-bg border border-status-avoid-border flex items-center justify-center text-status-avoid shrink-0">
                <AlertOctagon size={16} strokeWidth={1.5} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-[13px] font-semibold text-primary">{title}</h3>
                <p className="text-[12px] text-secondary mt-0.5 leading-relaxed">{message}</p>
              </div>
            </div>

            {error && (
              <div className="p-2.5 bg-surface-2 border border-subtle rounded-[2px]">
                <code className="text-[11.5px] text-status-avoid font-semibold block break-all">
                  {error.name}: {error.message}
                </code>
              </div>
            )}

            <div className="flex items-center justify-between pt-1 border-t border-subtle">
              <button
                type="button"
                onClick={() => this.setState({ showDetails: !showDetails })}
                className="text-xs text-secondary hover:text-primary flex items-center gap-1.5 transition-colors"
              >
                {showDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                <span>{showDetails ? 'Hide technical diagnostics' : 'Show technical diagnostics'}</span>
              </button>

              <div className="flex items-center gap-2">
                {this.props.onUndoAndReset && (
                  <button
                    type="button"
                    onClick={this.handleUndoAndReset}
                    className="btn btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
                  >
                    <RotateCcw size={13} />
                    <span>Undo Last Edit &amp; Recover</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="btn btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5"
                >
                  <RotateCcw size={13} />
                  <span>Try Again</span>
                </button>
                <button
                  type="button"
                  onClick={this.handleReload}
                  className="btn btn-primary px-3 py-1.5 text-xs flex items-center gap-1.5"
                >
                  <span>{this.props.reloadLabel || 'Reload Workspace'}</span>
                </button>
              </div>
            </div>

            {showDetails && (
              <div className="flex flex-col gap-2 pt-2 border-t border-subtle animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-secondary">Diagnostic Stack Trace</span>
                  <button
                    type="button"
                    onClick={this.handleCopyDiagnostic}
                    className="text-[11px] text-secondary hover:text-primary flex items-center gap-1 transition-colors"
                  >
                    {copied ? (
                      <Check size={12} strokeWidth={1.5} className="text-status-clear" />
                    ) : (
                      <Copy size={12} strokeWidth={1.5} />
                    )}
                    <span>{copied ? 'Copied to clipboard' : 'Copy stack'}</span>
                  </button>
                </div>
                <pre className="p-3 bg-surface-2 text-secondary text-[11px] leading-relaxed border border-subtle rounded-[2px] overflow-x-auto max-h-48 select-text">
                  {error?.stack || 'No stack trace'}
                  {errorInfo?.componentStack ? `\n\nComponent Hierarchy:\n${errorInfo.componentStack}` : ''}
                </pre>
              </div>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export function withErrorBoundary<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  boundaryProps?: Omit<ErrorBoundaryProps, 'children'>
) {
  return function ComponentWithErrorBoundary(props: P) {
    return (
      <ErrorBoundary {...boundaryProps}>
        <WrappedComponent {...props} />
      </ErrorBoundary>
    );
  };
}
