import express, { type Express, type Request, type Response } from "express";
import { createAuthRouter } from "./modules/auth/auth.routes";
import type { AuthService } from "./modules/auth/auth.service";
import type { TokenSigner } from "./modules/auth/auth.port";
import { createEventsRouter } from "./modules/events/events.routes";
import type { EventsService } from "./modules/events/events.service";
import { AppError, errorHandler } from "./shared/errors";

export interface AppDeps {
  authService?: AuthService;
  eventsService?: EventsService;
  tokenSigner?: TokenSigner;
}

export function createApp(deps: AppDeps = {}): Express {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  if (deps.authService) {
    app.use("/api/auth", createAuthRouter(deps.authService));
  }

  if (deps.eventsService && deps.tokenSigner) {
    app.use(
      "/api/events",
      createEventsRouter(deps.eventsService, deps.tokenSigner),
    );
  }

  app.use((_req: Request, _res: Response, next) => {
    next(new AppError(404, "not_found", "Route not found"));
  });

  app.use(errorHandler);

  return app;
}
