import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import { ErrorBoundary, RouteErrorFallback } from "../ErrorBoundary";

function Boom({ shouldThrow, message = "Simulated render crash" }: { shouldThrow: boolean; message?: string }) {
  if (shouldThrow) {
    throw new Error(message);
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
      </ErrorBoundary>,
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
      </ErrorBoundary>,
    );

    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload page" })).toBeTruthy();
    expect(consoleErrorSpy).toHaveBeenCalled();

    shouldThrow = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByText("Recovered content")).toBeTruthy();
  });

  it("hides Try again on lazy chunk load errors and uses Reload page copy", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Boom
          shouldThrow
          message="Failed to fetch dynamically imported module: https://example.com/assets/chunk.js"
        />
      </ErrorBoundary>,
    );

    expect(screen.getByText(/newer version of the app may be available/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Reload page" })).toBeTruthy();
  });

  it("shows fallback copy when error message is empty", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Boom shouldThrow message="" />
      </ErrorBoundary>,
    );

    expect(
      screen.getByText("An unexpected error occurred while rendering this page."),
    ).toBeTruthy();
  });

  it("catches route render errors via RouteErrorFallback inside RouterProvider", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const memRouter = createMemoryRouter(
      [
        {
          path: "/boom",
          element: <Boom shouldThrow message="Route exploded" />,
          errorElement: <RouteErrorFallback />,
        },
      ],
      { initialEntries: ["/boom"] },
    );

    render(<RouterProvider router={memRouter} />);

    expect(await screen.findByText("Something went wrong")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload page" })).toBeTruthy();
  });
});
