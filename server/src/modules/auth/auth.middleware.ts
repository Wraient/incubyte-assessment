import type { NextFunction, Request, Response } from "express";
import { AppError } from "../../shared/errors";
import type { TokenClaims } from "./auth.port";

declare global {
  namespace Express {
    interface Request {
      user?: TokenClaims;
    }
  }
}

export function requireAuth(tokens: { verify(token: string): TokenClaims }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.get("authorization") ?? "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      next(new AppError(401, "invalid_token", "Missing or invalid token"));
      return;
    }
    try {
      req.user = tokens.verify(token);
      next();
    } catch {
      next(new AppError(401, "invalid_token", "Missing or invalid token"));
    }
  };
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== "admin") {
    next(new AppError(403, "forbidden", "Admin access required"));
    return;
  }
  next();
}
