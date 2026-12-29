import { describe, expect, it } from "vitest";
import { ApiError } from "@/apis/client";
import { getUserFacingApiError } from "@/utils/api-error-message";

describe("getUserFacingApiError", () => {
  it("maps known error codes to English copy", () => {
    expect(
      getUserFacingApiError(
        new ApiError("Thông tin đăng nhập không hợp lệ", "INVALID_CREDENTIALS", 401),
        "Please try again."
      )
    ).toBe("The email or password is incorrect.");
  });

  it("maps common HTTP statuses when the error code is unknown", () => {
    expect(
      getUserFacingApiError(
        new ApiError("Không có quyền truy cập", "UNKNOWN_CODE", 403),
        "Please try again."
      )
    ).toBe("You do not have permission to perform this action.");
  });

  it("uses the English fallback instead of unknown server messages or details", () => {
    expect(
      getUserFacingApiError(
        new ApiError("Không thể thực hiện thao tác", "UNKNOWN_CODE", 400, [
          { field: "name", message: "Tên không được để trống" },
        ]),
        "We could not complete this action."
      )
    ).toBe("We could not complete this action.");
  });

  it("does not expose messages from ordinary errors", () => {
    expect(
      getUserFacingApiError(new Error("Có lỗi xảy ra"), "Something went wrong.")
    ).toBe("Something went wrong.");
  });

  it("translates Vietnamese validation error messages into clean English", () => {
    expect(
      getUserFacingApiError(
        new ApiError("Ngày bắt đầu phải trước hoặc bằng hạn chót", "VALIDATION_ERROR", 400),
        "Failed to update card."
      )
    ).toBe("Start date must be before or equal to due date.");

    expect(
      getUserFacingApiError(
        new ApiError("Dữ liệu đầu vào không hợp lệ", "VALIDATION_ERROR", 400, [
          { field: "dueDate", message: "Ngày bắt đầu phải trước hoặc bằng hạn chót" },
        ]),
        "Failed to update card."
      )
    ).toBe("Start date must be before or equal to due date.");
  });

  it("handles AI_PLANNER_FAILED, AI_SERVICE_DISABLED, and PROMPT_INJECTION_BLOCKED", () => {
    expect(
      getUserFacingApiError(
        new ApiError("Upstream LLM timed out", "AI_PLANNER_FAILED", 502),
        "Fallback"
      )
    ).toBe("Upstream LLM timed out");

    expect(
      getUserFacingApiError(
        new ApiError("Lỗi tạo kế hoạch AI", "AI_PLANNER_FAILED", 502),
        "Fallback"
      )
    ).toBe("The AI planner could not generate a sprint plan. Please retry.");

    expect(
      getUserFacingApiError(
        new ApiError("AI disabled", "AI_SERVICE_DISABLED", 503),
        "Fallback"
      )
    ).toBe("AI features are temporarily disabled by the administrator.");

    expect(
      getUserFacingApiError(
        new ApiError("Blocked", "PROMPT_INJECTION_BLOCKED", 400),
        "Fallback"
      )
    ).toBe(
      "Your input was blocked by the prompt security firewall. Please rephrase and try again."
    );
  });
});
