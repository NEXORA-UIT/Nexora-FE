import * as React from "react";
import { fireEvent, render as rtlRender, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/apis/client";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import type { KnowledgeDocument } from "@/types/knowledge-base";
import { DocumentPreviewDrawer, MAX_TEXT_PREVIEW_BYTES } from "../DocumentPreviewDrawer";

const render = (ui: React.ReactElement) => rtlRender(<MemoryRouter>{ui}</MemoryRouter>);

function makeDoc(overrides: Partial<KnowledgeDocument> = {}): KnowledgeDocument {
  return {
    id: "doc-1",
    boardId: "b-1",
    fileName: "guide.pdf",
    fileExtension: "pdf",
    fileSize: 4096,
    status: "READY",
    chunkCount: 8,
    uploaderName: "Alice",
    errorMessage: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("DocumentPreviewDrawer", () => {
  const createObjectUrlSpy = vi.fn(() => "blob:http://localhost/mock-preview");
  const revokeObjectUrlSpy = vi.fn();

  beforeEach(() => {
    vi.restoreAllMocks();
    createObjectUrlSpy.mockClear();
    revokeObjectUrlSpy.mockClear();
    Object.defineProperty(URL, "createObjectURL", {
      value: createObjectUrlSpy,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: revokeObjectUrlSpy,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("seeds the assistant with the board and source document", async () => {
    function Location() {
      return <output data-testid="location-state">{JSON.stringify(useLocation().state)}</output>;
    }
    vi.spyOn(knowledgeBaseApi, "downloadDocument").mockResolvedValueOnce({
      blob: new Blob(["ok"]),
      fileName: "guide.pdf",
      mimeType: "application/pdf",
    });
    render(
      <>
        <Location />
        <DocumentPreviewDrawer
          document={makeDoc()}
          canManage
          onClose={vi.fn()}
          onDownload={vi.fn()}
        />
      </>
    );
    fireEvent.click(await screen.findByText("Ask AI about this doc"));
    expect(screen.getByTestId("location-state").textContent).toContain('"documentId":"doc-1"');
  });

  it("renders PDF iframe with initialPage anchor and revokes Blob URL on unmount", async () => {
    const pdfBlob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    vi.spyOn(knowledgeBaseApi, "downloadDocument").mockResolvedValueOnce({
      blob: pdfBlob,
      fileName: "guide.pdf",
      mimeType: "application/pdf",
    });

    const { unmount } = render(
      <DocumentPreviewDrawer
        document={makeDoc()}
        initialPage={3}
        canManage={true}
        onClose={vi.fn()}
        onDownload={vi.fn()}
      />
    );

    const frame = await screen.findByTitle(/Preview of guide\.pdf/i);
    expect(frame.getAttribute("src")).toBe("blob:http://localhost/mock-preview#page=3");

    unmount();
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:http://localhost/mock-preview");
  });

  it("renders TXT/MD as safe plain text and truncates over 200 KB with notice", async () => {
    const oversized = `<script>alert(1)</script>\n${"A".repeat(MAX_TEXT_PREVIEW_BYTES + 200)}`;
    const txtBlob = new Blob([oversized], { type: "text/plain" });
    vi.spyOn(knowledgeBaseApi, "downloadDocument").mockResolvedValueOnce({
      blob: txtBlob,
      fileName: "notes.md",
      mimeType: "text/markdown",
    });

    const onDownload = vi.fn();
    const doc = makeDoc({ fileName: "notes.md", fileExtension: "md" });
    render(
      <DocumentPreviewDrawer
        document={doc}
        canManage={false}
        onClose={vi.fn()}
        onDownload={onDownload}
      />
    );

    expect(await screen.findByText(/Preview truncated at 200 KB/i)).toBeDefined();
    const pre = document.querySelector("pre");
    expect(pre?.textContent?.startsWith("<script>alert(1)</script>")).toBe(true);
    expect(pre?.textContent?.length).toBeLessThanOrEqual(MAX_TEXT_PREVIEW_BYTES);
    fireEvent.click(screen.getByRole("button", { name: /Download full file/i }));
    expect(onDownload).toHaveBeenCalledWith(doc);
  });

  it("shows metadata and Download button for DOCX files without calling iframe", async () => {
    const doc = makeDoc({ fileName: "proposal.docx", fileExtension: "docx", fileSize: 12000 });
    const downloadSpy = vi.spyOn(knowledgeBaseApi, "downloadDocument");
    const onDownload = vi.fn();

    render(
      <DocumentPreviewDrawer
        document={doc}
        canManage={false}
        onClose={vi.fn()}
        onDownload={onDownload}
      />
    );

    expect(screen.getByText(/Inline preview is not available for DOCX/i)).toBeDefined();
    expect(downloadSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Download DOCX/i }));
    expect(onDownload).toHaveBeenCalledWith(doc);
  });

  it("allows opening FAILED document preview with error banner and Retry action", async () => {
    vi.spyOn(knowledgeBaseApi, "downloadDocument").mockResolvedValueOnce({
      blob: new Blob(["%PDF-1.4"], { type: "application/pdf" }),
      fileName: "broken.pdf",
      mimeType: "application/pdf",
    });
    const onRetry = vi.fn();
    const failedDoc = makeDoc({
      fileName: "broken.pdf",
      status: "FAILED",
      errorMessage: "Failed to extract text",
    });

    render(
      <DocumentPreviewDrawer
        document={failedDoc}
        canManage={true}
        onClose={vi.fn()}
        onDownload={vi.fn()}
        onRetry={onRetry}
      />
    );

    expect(await screen.findByText(/Failed to extract text/i)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(onRetry).toHaveBeenCalledWith(failedDoc);
  });

  it("displays clear English message when preview fetch returns 403", async () => {
    vi.spyOn(knowledgeBaseApi, "downloadDocument").mockRejectedValueOnce(
      new ApiError("You do not have access to this document.", "FORBIDDEN", 403)
    );

    render(
      <DocumentPreviewDrawer
        document={makeDoc()}
        canManage={false}
        onClose={vi.fn()}
        onDownload={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/You do not have access to this document\./i)).toBeDefined();
    });
  });
});
