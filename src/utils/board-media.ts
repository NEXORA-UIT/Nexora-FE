import { getUserFacingApiError } from "@/utils/api-error-message";

export const MAX_BOARD_MEDIA_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ACCEPTED_BOARD_MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export const BOARD_MEDIA_ACCEPT_ATTR = ACCEPTED_BOARD_MEDIA_TYPES.join(",");

/**
 * Maps board media upload/delete API errors (400/403/413/415) to clear user-facing copy
 * without overriding the 25 MB limit message used by card attachments.
 */
export function getBoardMediaErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null) {
    const candidate = error as { status?: number; code?: string };
    if (candidate.status === 413 || candidate.code === "PAYLOAD_TOO_LARGE") {
      return "Image size exceeds the 10 MB limit. Please choose a smaller file.";
    }
    if (candidate.status === 415 || candidate.code === "UNSUPPORTED_MEDIA_TYPE") {
      return "Unsupported image format. Please upload a PNG, JPEG, or WEBP image.";
    }
    if (candidate.code === "BOARD_MEDIA_REQUIRED") {
      return "Please select an image file to upload.";
    }
    if (candidate.code === "BOARD_MEDIA_EMPTY") {
      return "The selected file is empty. Please choose a valid image.";
    }
  }
  return getUserFacingApiError(error, fallback);
}

/**
 * Validates a board cover or background image file before uploading.
 * Returns a user-facing error string on rejection, or null when valid.
 */
export function validateBoardMediaFile(file: File): string | null {
  const mime = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();

  if (mime === "image/svg+xml" || name.endsWith(".svg")) {
    return "SVG files are not allowed. Please upload a PNG, JPEG, or WEBP image.";
  }

  const isAcceptedMime = (ACCEPTED_BOARD_MEDIA_TYPES as readonly string[]).includes(mime);
  if (!isAcceptedMime && (mime || !/\.(png|jpe?g|webp)$/.test(name))) {
    return "Unsupported image format. Please upload a PNG, JPEG, or WEBP image.";
  }

  if (file.size <= 0) {
    return "The selected file is empty. Please choose a valid image.";
  }

  if (file.size > MAX_BOARD_MEDIA_SIZE_BYTES) {
    return "Image size exceeds the 10 MB limit. Please choose a smaller file.";
  }

  return null;
}

/**
 * Checks whether a media URL points to the authenticated backend board media endpoint.
 */
export function isApiBoardMediaUrl(url: string): boolean {
  return /^\/api\/v1\/boards\/[\w-]+\/(cover|background)\/[\w-]+[\w.-]*$/.test(url);
}

/**
 * Strips the leading `/api/v1` prefix so `apiClient` (whose baseURL already
 * includes `/api/v1`) does not double-prefix the path.
 */
export function stripApiV1Prefix(url: string): string {
  return url.startsWith("/api/v1") ? url.slice("/api/v1".length) : url;
}

/**
 * Checks whether a URL is an external HTTP(S) URL that can be loaded directly.
 */
export function isExternalHttpUrl(url: string): boolean {
  if (!/^https?:\/\//i.test(url) || /["'\\\s]/.test(url)) return false;
  try {
    const parsed = new URL(url);
    return !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}
