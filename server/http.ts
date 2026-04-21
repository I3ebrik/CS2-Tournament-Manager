import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ZodType } from "zod";
import { ApiError } from "./errors";

export type SuccessEnvelope<T> = {
  ok: true;
  data: T;
};

export type ErrorEnvelope = {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export function sendOk<T>(res: Response, data: T, status = 200) {
  return res.status(status).json({ ok: true, data } satisfies SuccessEnvelope<T>);
}

export function parseWithSchema<T>(schema: ZodType<T>, input: unknown, message?: string): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new ApiError(400, "VALIDATION_ERROR", message ?? "Request validation failed", {
      issues: parsed.error.issues,
    });
  }
  return parsed.data;
}

export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

export function parseParams<T>(schema: ZodType<T>, req: Request, message?: string): T {
  return parseWithSchema(schema, req.params, message ?? "Route params are invalid");
}

export function parseBody<T>(schema: ZodType<T>, req: Request, message?: string): T {
  return parseWithSchema(schema, req.body, message ?? "Request body is invalid");
}
