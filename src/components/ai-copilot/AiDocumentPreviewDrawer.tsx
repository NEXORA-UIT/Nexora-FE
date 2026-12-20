import * as React from "react";
import { AlertCircle, Download, FileText, Loader2, X } from "lucide-react";
import { ApiError } from "@/apis/client";
import { aiApi } from "@/apis/ai.api";
import { Button } from "@/components/ui/button";
import {
  DialogContent,
  DialogDescription,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";

export const MAX_AI_DOC_PREVIEW_BYTES = 200 * 1024;

export interface AiDocumentPreviewTarget {
  documentId: string;
  fileName: string;
  pageNumber?: number | null;
}

export interface AiDocumentPreviewDrawerProps {
  target: AiDocumentPreviewTarget | null;
  onClose: () => void;
}

async function readBlobTextSlice(blob: Blob, maxBytes: number): Promise<string> {
  const sliced = blob.size > maxBytes ? blob.slice(0, maxBytes) : blob;
  if (typeof sliced.arrayBuffer === "function") {
    const buffer = await sliced.arrayBuffer();
    return new TextDecoder("utf-8").decode(buffer, { stream: true });
  }
  if (typeof sliced.text === "function") {
    return sliced.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file preview."));
    reader.readAsText(sliced);
  });
}

export const AiDocumentPreviewDrawer: React.FC<AiDocumentPreviewDrawerProps> = ({
  target,
  onClose,
}) => {
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [blobUrl, setBlobUrl] = React.useState<string | null>(null);
  const [rawBlob, setRawBlob] = React.useState<Blob | null>(null);
  const [downloadName, setDownloadName] = React.useState<string>("");
  const [textContent, setTextContent] = React.useState<string | null>(null);
  const [isTruncated, setIsTruncated] = React.useState(false);

  const documentId = target?.documentId ?? null;
  const fileName = target?.fileName ?? null;
  const ext = fileName?.split(".").pop()?.toLowerCase() ?? "";
  const isPdf = ext === "pdf";
  const isText = ext === "txt" || ext === "md";

  React.useEffect(() => {
    if (!documentId || !fileName) {
      setBlobUrl(null);
      setRawBlob(null);
      setTextContent(null);
      setIsTruncated(false);
      setError(null);
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    let activeUrl: string | null = null;

    setIsLoading(true);
    setError(null);
    setBlobUrl(null);
    setRawBlob(null);
    setTextContent(null);
    setIsTruncated(false);

    void (async () => {
      try {
        const result = await aiApi.downloadDocument(documentId, fileName, controller.signal);
        if (cancelled) return;
        setRawBlob(result.blob);
        setDownloadName(result.fileName || fileName);

        if (isPdf) {
          const normalizedMime = (result.mimeType || "").toLowerCase();
          if (!normalizedMime.startsWith("application/pdf")) {
            setError(
              "Unable to render inline PDF preview for this content type. Please download the file."
            );
            return;
          }
          const safePdfBlob = new Blob([result.blob], { type: "application/pdf" });
          activeUrl = URL.createObjectURL(safePdfBlob);
          setBlobUrl(activeUrl);
        } else if (isText) {
          const truncated = result.blob.size > MAX_AI_DOC_PREVIEW_BYTES;
          const text = await readBlobTextSlice(result.blob, MAX_AI_DOC_PREVIEW_BYTES);
          if (cancelled) return;
          setTextContent(text);
          setIsTruncated(truncated);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
          setError("Source document is no longer available.");
        } else {
          setError(
            err instanceof Error && err.message.trim()
              ? err.message
              : "Failed to load document preview."
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [documentId, fileName, isPdf, isText]);

  const handleDownload = () => {
    if (!rawBlob || !target) return;
    const url = URL.createObjectURL(rawBlob);
    const link = document.createElement("a");
    link.href = url;
    link.download = downloadName || target.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const pdfSrc =
    blobUrl && target?.pageNumber && target.pageNumber > 0
      ? `${blobUrl}#page=${target.pageNumber}`
      : blobUrl;

  return (
    <DialogRoot open={Boolean(target)} onOpenChange={(open) => !open && onClose()}>
      {target && (
        <DialogContent size="drawer" className="border-l border-neutral-200 bg-white">
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-neutral-200 px-5 py-4">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-emerald-600" />
                <DialogTitle
                  className="truncate text-sm font-bold text-neutral-900"
                  title={target.fileName}
                >
                  {target.fileName}
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs text-neutral-500">
                {target.pageNumber && target.pageNumber > 0
                  ? `Cited reference · Page ${target.pageNumber}`
                  : "Cited document preview"}
              </DialogDescription>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {rawBlob && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleDownload}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </Button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close document preview"
                className="rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {isLoading && (
              <div className="flex h-64 flex-col items-center justify-center gap-2 text-xs text-neutral-500">
                <Loader2 className="h-6 w-6 animate-spin text-primary-600" />
                <span>Loading document preview...</span>
              </div>
            )}

            {!isLoading && error && (
              <div
                role="alert"
                className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-8 text-center"
              >
                <AlertCircle className="h-8 w-8 text-rose-500" />
                <p className="text-sm font-semibold text-rose-900">{error}</p>
              </div>
            )}

            {!isLoading && !error && isPdf && pdfSrc && (
              <iframe
                key={pdfSrc}
                title={`Preview of ${target.fileName}`}
                src={pdfSrc}
                className="h-[calc(100dvh-160px)] min-h-[280px] w-full rounded-xl border border-neutral-200 bg-neutral-50"
              />
            )}

            {!isLoading && !error && isText && textContent !== null && (
              <div className="space-y-3">
                {isTruncated && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800">
                    <span>Preview truncated at 200 KB.</span>
                    {rawBlob && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleDownload}
                        className="h-7 border-amber-300 bg-white px-2.5 text-xs text-amber-900"
                      >
                        Download full file
                      </Button>
                    )}
                  </div>
                )}
                <pre className="whitespace-pre-wrap break-words rounded-xl border border-neutral-200 bg-neutral-50 p-4 font-mono text-xs leading-relaxed text-neutral-800">
                  {textContent}
                </pre>
              </div>
            )}

            {!isLoading && !error && !isPdf && !isText && rawBlob && (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center">
                <FileText className="h-8 w-8 text-primary-600" />
                <p className="text-sm font-semibold text-neutral-900">
                  Inline preview is not available for this file format
                </p>
                <Button type="button" size="sm" onClick={handleDownload} className="gap-1.5">
                  <Download className="h-3.5 w-3.5" />
                  Download {target.fileName}
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      )}
    </DialogRoot>
  );
};
