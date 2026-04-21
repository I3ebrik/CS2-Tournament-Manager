import { ZodError } from "zod";

export type ApiErrorPayload = {
  code: string;
  message: string;
  details?: unknown;
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;

  if (error instanceof ZodError) {
    return new ApiError(400, "VALIDATION_ERROR", "Request validation failed", {
      issues: error.issues,
    });
  }

  if (error instanceof Error) {
    return new ApiError(500, "INTERNAL_ERROR", error.message || "Internal server error");
  }

  return new ApiError(500, "INTERNAL_ERROR", "Internal server error");
}

export function createErrorPayload(error: ApiError): ApiErrorPayload {
  return {
    code: error.code,
    message: error.message,
    details: error.details,
  };
}
