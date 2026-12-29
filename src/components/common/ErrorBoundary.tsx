import React from "react";
import { isRouteErrorResponse, useRouteError } from "react-router-dom";

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

const CHUNK_LOAD_ERROR_RE =
  /Failed to fetch dynamically imported module|Loading chunk [\d]+ failed|Importing a module script failed|error loading dynamically imported module/i;

function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  const name = error instanceof Error ? error.name : "";
  return name === "ChunkLoadError" || CHUNK_LOAD_ERROR_RE.test(message);
}

interface ErrorFallbackViewProps {
  error: unknown;
  onReset?: () => void;
  fullScreen?: boolean;
}

export function ErrorFallbackView({
  error,
  onReset,
  fullScreen = false,
}: ErrorFallbackViewProps) {
  const chunkError = isChunkLoadError(error);
  const rawMessage =
    error instanceof Error
      ? error.message
      : isRouteErrorResponse(error)
        ? error.statusText || `${error.status} error`
        : "";
  const description = chunkError
    ? "A newer version of the app may be available. Please reload the page to continue."
    : import.meta.env.DEV && rawMessage.trim()
      ? rawMessage
      : "An unexpected error occurred while rendering this page.";

  return (
    <div
      role="alert"
      className={
        fullScreen
          ? "flex min-h-screen flex-col items-center justify-center bg-background p-6 text-center text-foreground"
          : "flex min-h-[50vh] flex-col items-center justify-center bg-background p-6 text-center text-foreground"
      }
    >
      <div className="max-w-md space-y-4 rounded-xl border border-border bg-card p-6 shadow-sm">
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        <div className="flex items-center justify-center gap-3 pt-2">
          {!chunkError && onReset ? (
            <button
              type="button"
              onClick={onReset}
              className="rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-accent"
            >
              Try again
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Reload page
          </button>
        </div>
      </div>
    </div>
  );
}

export function RouteErrorFallback() {
  const error = useRouteError();
  React.useEffect(() => {
    console.error("[RouteErrorFallback] Uncaught route error:", error);
  }, [error]);
  return <ErrorFallbackView error={error} />;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("[ErrorBoundary] Uncaught render error:", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <ErrorFallbackView
          error={this.state.error}
          onReset={this.handleReset}
          fullScreen
        />
      );
    }
    return this.props.children;
  }
}
