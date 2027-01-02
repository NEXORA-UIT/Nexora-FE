import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BoardRealtimeStatus } from "../BoardRealtimeStatus";

describe("BoardRealtimeStatus", () => {
  it("requires sign in even when a previous room is still joined", () => {
    render(<BoardRealtimeStatus status="auth-required" isJoined refreshError={null} />);
    expect(screen.getByRole("status").textContent).toContain("require a valid session");
  });

  it("tells the user realtime is reconnecting while writes remain available", () => {
    render(<BoardRealtimeStatus status="reconnecting" isJoined={false} refreshError={null} />);

    expect(screen.getByRole("status").textContent).toContain("Reconnecting live updates");
    expect(screen.getByRole("status").textContent).toContain("Save actions remain available");
  });

  it("shows a refresh warning together with connection state in one status message", () => {
    render(
      <BoardRealtimeStatus
        status="reconnecting"
        isJoined={false}
        refreshError="Network unavailable"
      />
    );

    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Board refresh failed");
    expect(screen.getByRole("status").textContent).toContain("last loaded data");
  });

  it("announces the board is live after the board JOIN is acknowledged", () => {
    render(<BoardRealtimeStatus status="connected" isJoined refreshError={null} />);

    expect(screen.getByRole("status").textContent).toContain("Live updates connected");
  });
});
