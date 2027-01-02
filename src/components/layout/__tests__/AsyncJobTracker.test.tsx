import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AsyncJobTracker } from "../AsyncJobTracker";
import { jobsApi } from "@/apis/jobs.api";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("@/apis/jobs.api", () => ({
  jobsApi: {
    listJobs: vi.fn(),
    cancelJob: vi.fn(),
  },
}));

vi.mock("@/providers/realtime-hooks", () => ({
  useRealtime: () => ({ client: null }),
}));

vi.mock("@/stores/workspace.store", () => ({
  useWorkspaceStore: (selector: (s: { activeWorkspaceId: string }) => unknown) =>
    selector({ activeWorkspaceId: "ws-1" }),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("AsyncJobTracker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders nothing when there are no jobs", async () => {
    vi.mocked(jobsApi.listJobs).mockResolvedValueOnce([]);
    const { container } = render(
      <MemoryRouter>
        <AsyncJobTracker />
      </MemoryRouter>
    );

    await waitFor(() => expect(jobsApi.listJobs).toHaveBeenCalledTimes(1));
    expect(container.firstChild).toBeNull();
  });

  it("shows active job progress, cancels running job, and navigates on View result", async () => {
    vi.mocked(jobsApi.listJobs).mockResolvedValueOnce([
      {
        id: "job-1",
        type: "WIKI_CONVERT",
        status: "RUNNING",
        progress: 60,
        resultJson: null,
      },
      {
        id: "job-2",
        type: "AUTO_WIKI_DIFF",
        status: "COMPLETED",
        progress: 100,
        resultJson: { pageId: "p-42" },
      },
    ]);
    vi.mocked(jobsApi.cancelJob).mockResolvedValueOnce({
      id: "job-1",
      type: "WIKI_CONVERT",
      status: "CANCELLED",
      progress: 60,
    });

    render(
      <MemoryRouter>
        <AsyncJobTracker />
      </MemoryRouter>
    );

    const pill = await screen.findByRole("button", { name: /1 job running/i });
    fireEvent.click(pill);

    expect(screen.getByText("Converting file to Wiki")).toBeDefined();
    expect(screen.getByText("60%")).toBeDefined();
    expect(screen.getByText("Generating Wiki update")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    await waitFor(() => expect(jobsApi.cancelJob).toHaveBeenCalledWith("job-1"));

    fireEvent.click(screen.getByRole("button", { name: /View result/i }));
    expect(mockNavigate).toHaveBeenCalledWith("/knowledge?pageId=p-42");
  });
});
