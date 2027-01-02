import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { KnowledgeDocument } from "@/types/knowledge-base";
import { ApiError } from "@/apis/client";
import { DocumentUploadModal } from "../DocumentUploadModal";

function makeDoc(overrides: Partial<KnowledgeDocument> = {}): KnowledgeDocument {
  return {
    id: "doc-1",
    boardId: "b-1",
    fileName: "spec.pdf",
    fileExtension: "pdf",
    fileSize: 2048,
    status: "READY",
    chunkCount: 5,
    uploaderName: "Alice",
    errorMessage: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("DocumentUploadModal", () => {
  it("opens the existing document after a duplicate upload", async () => {
    const openExisting = vi.fn();
    const details = [{ message: "Duplicate", existingDocumentId: "doc-1" }];
    const upload = vi
      .fn()
      .mockRejectedValue(new ApiError("Duplicate", "DOCUMENT_DUPLICATE", 409, details));
    render(
      <DocumentUploadModal
        open
        onOpenChange={vi.fn()}
        onUpload={upload}
        isUploading={false}
        uploadProgress={0}
        onOpenExistingDocument={openExisting}
      />
    );
    fireEvent.change(screen.getByLabelText(/Upload document/i), {
      target: { files: [new File(["ok"], "doc.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(await screen.findByText("Open existing document"));
    expect(openExisting).toHaveBeenCalledWith("doc-1");
  });
  it("closes modal after uploading a READY document", async () => {
    const onOpenChange = vi.fn();
    const onUpload = vi.fn().mockResolvedValueOnce(makeDoc({ status: "READY" }));

    render(
      <DocumentUploadModal
        open={true}
        onOpenChange={onOpenChange}
        onUpload={onUpload}
        isUploading={false}
        uploadProgress={0}
      />
    );

    const file = new File(["ok"], "ready.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/Upload document/i), { target: { files: [file] } });

    await waitFor(() => {
      expect(onUpload).toHaveBeenCalledWith(file);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it("keeps modal open with error banner and Retry Ingestion button when upload returns FAILED", async () => {
    const failedDoc = makeDoc({
      id: "doc-fail",
      fileName: "broken.pdf",
      status: "FAILED",
      errorMessage: "Embedding provider timeout",
    });
    const readyDoc = makeDoc({ id: "doc-fail", fileName: "broken.pdf", status: "READY" });
    const onOpenChange = vi.fn();
    const onUpload = vi.fn().mockResolvedValueOnce(failedDoc);
    const onRetry = vi.fn().mockResolvedValueOnce(readyDoc);

    render(
      <DocumentUploadModal
        open={true}
        onOpenChange={onOpenChange}
        onUpload={onUpload}
        onRetry={onRetry}
        isUploading={false}
        uploadProgress={0}
      />
    );

    const file = new File(["bad"], "broken.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/Upload document/i), { target: { files: [file] } });

    expect(await screen.findByText(/Embedding provider timeout/i)).toBeDefined();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);

    const retryBtn = screen.getByRole("button", { name: /Retry Ingestion/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(onRetry).toHaveBeenCalledWith(failedDoc);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  it("keeps modal open and shows error message when upload throws", async () => {
    const onOpenChange = vi.fn();
    const onUpload = vi.fn().mockRejectedValueOnce(new Error("Upload rejected by server"));

    render(
      <DocumentUploadModal
        open={true}
        onOpenChange={onOpenChange}
        onUpload={onUpload}
        isUploading={false}
        uploadProgress={0}
      />
    );

    const file = new File(["x"], "err.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/Upload document/i), { target: { files: [file] } });

    expect(await screen.findByText(/Upload rejected by server/i)).toBeDefined();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
