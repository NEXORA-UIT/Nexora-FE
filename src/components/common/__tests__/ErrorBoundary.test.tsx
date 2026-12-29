import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ErrorBoundary } from "../ErrorBoundary";

function Boom({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("Simulated render crash");
  }
  return <div>Safe content</div>;
}

describe("ErrorBoundary", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders children normally when no error occurs", () => {
    render(
      <ErrorBoundary>
        <Boom shouldThrow={false} />
      </ErrorBoundary>
    );

    expect(screen.getByText("Safe content")).toBeTruthy();
  });

  it("catches uncaught render errors and displays fallback UI with Try again recovery", () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    let shouldThrow = true;
    function ToggleableBoom() {
      if (shouldThrow) {
        throw new Error("Simulated render crash");
      }
      return <div>Recovered content</div>;
    }

    render(
      <ErrorBoundary>
        <ToggleableBoom />
      </ErrorBoundary>
    );

    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText("Simulated render crash")).toBeTruthy();
    expect(consoleErrorSpy).toHaveBeenCalled();

    shouldThrow = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByText("Recovered content")).toBeTruthy();
  });
});
