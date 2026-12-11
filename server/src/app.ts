import express, { type Express, type Request, type Response } from "express";

export function createApp(): Express {
  const app = express();
  app.use(express.json());

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: { code: "not_found", message: "Route not found" },
    });
  });

  return app;
}
