import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { DocumentDropzone } from "../DocumentDropzone";

describe("DocumentDropzone", () => {
  it("renders upload prompt and file format guidance", () => {
    render(<DocumentDropzone onUpload={vi.fn()} isUploading={false} progress={0} />);
    expect(screen.getByText(/Drag and drop project documents/i)).toBeDefined();
    expect(screen.getByText(/PDF, DOCX, or TXT up to 15MB/i)).toBeDefined();
  });

  it("handles file selection via file input", () => {
    const onUpload = vi.fn();
    render(<DocumentDropzone onUpload={onUpload} isUploading={false} progress={0} />);
    const file = new File(["dummy content"], "spec.pdf", { type: "application/pdf" });
    const input = screen.getByLabelText(/Upload document/i) as HTMLInputElement;

    fireEvent.change(input, { target: { files: [file] } });
    expect(onUpload).toHaveBeenCalledWith(file);
  });

  it("rejects unsupported .md and empty 0-byte files without calling onUpload", () => {
    const onUpload = vi.fn();
    render(<DocumentDropzone onUpload={onUpload} isUploading={false} progress={0} />);
    const input = screen.getByLabelText(/Upload document/i) as HTMLInputElement;

    fireEvent.change(input, {
      target: { files: [new File(["# hi"], "notes.md", { type: "text/markdown" })] },
    });
    fireEvent.change(input, {
      target: { files: [new File([], "empty.txt", { type: "text/plain" })] },
    });
    expect(onUpload).not.toHaveBeenCalled();
  });

  it("shows uploading progress indicator once without duplicating percentage", () => {
    render(<DocumentDropzone onUpload={vi.fn()} isUploading={true} progress={45} />);
    expect(screen.getByText("Uploading and queueing for ingestion...")).toBeDefined();
    expect(screen.getAllByText(/45%/).length).toBe(1);
    const input = screen.getByLabelText(/Upload document/i) as HTMLInputElement;
    expect(input.accept).toBe(".pdf,.docx,.txt");
  });
});
