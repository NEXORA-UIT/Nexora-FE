import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { DocumentTableRow } from "../DocumentTableRow";
import type { KnowledgeDocument } from "@/types/knowledge-base";

const mockDoc: KnowledgeDocument = {
  id: "doc-1",
  boardId: "b-1",
  fileName: "Architecture_Spec.pdf",
  fileExtension: "pdf",
  fileSize: 1048576, // 1 MB
  status: "READY",
  chunkCount: 18,
  uploaderName: "John Doe",
  createdAt: "2026-11-15T08:00:00Z",
  updatedAt: "2026-11-15T08:02:00Z",
};

describe("DocumentTableRow", () => {
  it("renders document details, uploaderName, size, and READY status badge", () => {
    render(
      <table>
        <tbody>
          <DocumentTableRow
            document={mockDoc}
            canManage={true}
            onPreview={vi.fn()}
            onDelete={vi.fn()}
            onDownload={vi.fn()}
          />
        </tbody>
      </table>
    );
    expect(screen.getByText("Architecture_Spec.pdf")).toBeDefined();
    expect(screen.getByText("1.0 MB")).toBeDefined();
    expect(screen.getByText("READY")).toBeDefined();
    expect(screen.getByText(/18 chunks/i)).toBeDefined();
    expect(screen.getByText(/John Doe/i)).toBeDefined();
  });

  it("triggers onPreview, onDownload, and onDelete for managers", () => {
    const onPreview = vi.fn();
    const onDownload = vi.fn();
    const onDelete = vi.fn();
    render(
      <table>
        <tbody>
          <DocumentTableRow
            document={mockDoc}
            canManage={true}
            onPreview={onPreview}
            onDownload={onDownload}
            onDelete={onDelete}
          />
        </tbody>
      </table>
    );
    fireEvent.click(screen.getByLabelText(/Preview Architecture_Spec\.pdf/i));
    expect(onPreview).toHaveBeenCalledWith(mockDoc);

    fireEvent.click(screen.getByLabelText(/Download Architecture_Spec\.pdf/i));
    expect(onDownload).toHaveBeenCalledWith(mockDoc);

    fireEvent.click(screen.getByLabelText(/Delete Architecture_Spec\.pdf/i));
    expect(onDelete).toHaveBeenCalledWith("doc-1");
  });

  it("hides Retry and Delete actions for MEMBER while keeping Preview and Download", () => {
    const failedDoc: KnowledgeDocument = {
      ...mockDoc,
      status: "FAILED",
      chunkCount: 0,
      uploadedBy: "550e8400-e29b-41d4-a716-446655440000",
      uploaderName: null,
      errorMessage: "Corrupted PDF stream",
    };
    render(
      <table>
        <tbody>
          <DocumentTableRow
            document={failedDoc}
            canManage={false}
            onPreview={vi.fn()}
            onDownload={vi.fn()}
            onRetry={vi.fn()}
            onDelete={vi.fn()}
          />
        </tbody>
      </table>
    );

    expect(screen.getByText(/Team member/i)).toBeDefined();
    expect(screen.queryByText(/550e8400-e29b-41d4-a716-446655440000/i)).toBeNull();
    expect(screen.getByText(/Indexing failed/i)).toBeDefined();
    expect(screen.getByText(/Corrupted PDF stream/i)).toBeDefined();
    expect(screen.getByLabelText(/Preview Architecture_Spec\.pdf/i)).toBeDefined();
    expect(screen.getByLabelText(/Download Architecture_Spec\.pdf/i)).toBeDefined();
    expect(screen.queryByLabelText(/Retry Architecture_Spec\.pdf/i)).toBeNull();
    expect(screen.queryByLabelText(/Delete Architecture_Spec\.pdf/i)).toBeNull();
  });

  it("shows Retry button for managers on FAILED documents and triggers onRetry", () => {
    const onRetry = vi.fn();
    const failedDoc: KnowledgeDocument = {
      ...mockDoc,
      status: "FAILED",
      errorMessage: "Embedding timeout",
    };
    render(
      <table>
        <tbody>
          <DocumentTableRow
            document={failedDoc}
            canManage={true}
            onPreview={vi.fn()}
            onDownload={vi.fn()}
            onRetry={onRetry}
            onDelete={vi.fn()}
          />
        </tbody>
      </table>
    );

    fireEvent.click(screen.getByLabelText(/Retry Architecture_Spec\.pdf/i));
    expect(onRetry).toHaveBeenCalledWith(failedDoc);
  });

  it("folds size below xl and upload date below 2xl without overlapping sticky actions", () => {
    const { container } = render(
      <table>
        <tbody>
          <DocumentTableRow
            document={mockDoc}
            canManage={true}
            onPreview={vi.fn()}
            onDownload={vi.fn()}
            onDelete={vi.fn()}
          />
        </tbody>
      </table>
    );
    const cells = container.querySelectorAll("td");
    expect(cells[1].className).toContain("hidden");
    expect(cells[1].className).toContain("xl:table-cell");
    expect(cells[2].className).toContain("hidden");
    expect(cells[2].className).toContain("2xl:table-cell");
    expect(cells[4].className).not.toContain("sticky");
  });

  it("renders long FAILED error messages in a full-width wrapping sub-row without truncation", () => {
    const longError =
      "Uploaded document is already being processed by another worker; please retry shortly.";
    const failedDoc: KnowledgeDocument = {
      ...mockDoc,
      status: "FAILED",
      errorMessage: longError,
    };
    const { container } = render(
      <table>
        <tbody>
          <DocumentTableRow
            document={failedDoc}
            canManage={true}
            onPreview={vi.fn()}
            onDownload={vi.fn()}
            onRetry={vi.fn()}
            onDelete={vi.fn()}
          />
        </tbody>
      </table>
    );

    const rows = container.querySelectorAll("tr");
    expect(rows).toHaveLength(2);
    const errorCell = rows[1].querySelector("td");
    expect(errorCell?.getAttribute("colspan")).toBe("5");
    const errorParagraph = screen.getByText(longError);
    expect(errorParagraph.className).not.toContain("truncate");
    expect(errorParagraph.className).toContain("break-words");
  });

  it("renders stacked mobile card layout with wrapped error detail and actions", () => {
    const failedDoc: KnowledgeDocument = {
      ...mockDoc,
      status: "FAILED",
      errorMessage: "Very long PDF extraction failure message that must wrap cleanly on mobile",
    };
    render(
      <DocumentTableRow
        variant="card"
        document={failedDoc}
        canManage={true}
        onPreview={vi.fn()}
        onDownload={vi.fn()}
        onRetry={vi.fn()}
        onDelete={vi.fn()}
      />
    );
    expect(screen.getByText("Architecture_Spec.pdf")).toBeDefined();
    expect(
      screen.getByText(/Very long PDF extraction failure message that must wrap cleanly on mobile/i)
    ).toBeDefined();
    expect(screen.getByLabelText(/Retry Architecture_Spec\.pdf/i)).toBeDefined();
    expect(screen.getByLabelText(/Delete Architecture_Spec\.pdf/i)).toBeDefined();
  });
});
