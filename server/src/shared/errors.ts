import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message },
    });
    return;
  }
  const maybeStatus = (err as { status?: unknown } | null)?.status;
  if (err instanceof SyntaxError && maybeStatus === 400) {
    res.status(400).json({
      error: { code: "validation_failed", message: "Malformed JSON body" },
    });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "validation_failed",
        message: "Invalid input",
        details: err.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }
  console.error(err);
  res.status(500).json({
    error: { code: "internal_error", message: "Internal server error" },
  });
}
